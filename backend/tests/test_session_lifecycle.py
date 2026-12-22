"""DB-backed integration tests for opaque server-managed session lifecycle."""

from __future__ import annotations

import uuid

import httpx
import pytest

from apps.identity.security import hash_password, hash_token
from apps.identity.sessions import SESSION_COOKIE_NAME
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_session_lifecycle_issue_rotate_and_revoke() -> None:
    """Verify opaque session hashing, rotation, org-switch guard, and revocation."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    org_unjoined = uuid.uuid4()
    user_1 = uuid.uuid4()
    user_2 = uuid.uuid4()
    email_1 = f"sess1+{org_a.hex[:6]}@example.com"
    email_2 = f"sess2+{org_a.hex[:6]}@example.com"
    pw_hash = await hash_password("CorrectHorseBatteryStaple!9")

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Org Alpha', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Org Beta', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Org Gamma', 'active', 'UTC', now(), now())",
                    (
                        org_a, f"alpha-{org_a.hex[:6]}",
                        org_b, f"beta-{org_b.hex[:6]}",
                        org_unjoined, f"gamma-{org_unjoined.hex[:6]}",
                    ),
                )
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Session User 1', %s, true, false, '', now(), now()), "
                    "(%s, %s, 'Session User 2', %s, true, false, '', now(), now())",
                    (user_1, email_1, pw_hash, user_2, email_2, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (uuid.uuid4(), org_a, user_1),
                )
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (uuid.uuid4(), org_b, user_1),
                )
                await set_tenant_context(conn, org_id=org_unjoined)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (uuid.uuid4(), org_unjoined, user_2),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)

            # Extra unknown command field rejected with 422
            bad_extra = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email_1, "password": "CorrectHorseBatteryStaple!9", "role": "admin"},
            )
            assert bad_extra.status_code == 422

            # Invalid password rejected with 401
            bad_pw = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email_1, "password": "wrong-password"},
            )
            assert bad_pw.status_code == 401

            # Login succeeds and sets HttpOnly SameSite=Lax opaque cookie
            login_resp = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email_1, "password": "CorrectHorseBatteryStaple!9"},
            )
            assert login_resp.status_code == 200
            token_1 = login_resp.cookies.get(SESSION_COOKIE_NAME)
            assert token_1
            set_cookie = login_resp.headers.get("set-cookie", "").lower()
            assert "httponly" in set_cookie
            assert "samesite=lax" in set_cookie

            # DB stores SHA-256 hash, never raw token
            async with acquire_connection() as conn:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT token_hash FROM identity_session WHERE user_id = %s",
                        (user_1,),
                    )
                    row = await cur.fetchone()
            assert row is not None
            assert row[0] != token_1
            assert row[0] == hash_token(token_1)

            # /me succeeds with token_1
            me_resp = await client.get("/api/v1/me")
            assert me_resp.status_code == 200
            assert me_resp.json()["user"]["email"] == email_1
            assert len(me_resp.json()["memberships"]) == 2

            # Switching to an unjoined org is denied with 403
            deny_switch = await client.post(
                "/api/v1/auth/switch-org",
                headers=csrf,
                json={"org_id": str(org_unjoined)},
            )
            assert deny_switch.status_code == 403

            # Rotate session explicitly -> old token_1 must immediately stop working
            rotate_resp = await client.post("/api/v1/auth/sessions/rotate", headers=csrf)
            assert rotate_resp.status_code == 200
            token_2 = rotate_resp.cookies.get(SESSION_COOKIE_NAME)
            assert token_2 and token_2 != token_1

            async with httpx.AsyncClient(
                transport=transport,
                base_url="http://testserver",
                cookies={SESSION_COOKIE_NAME: token_1},
            ) as stale_client:
                stale_me = await stale_client.get("/api/v1/me")
                assert stale_me.status_code == 401

            # Switch org rotates token again to token_3
            switch_resp = await client.post(
                "/api/v1/auth/switch-org",
                headers=csrf,
                json={"org_id": str(org_b)},
            )
            assert switch_resp.status_code == 200
            assert switch_resp.json()["active_org_id"] == str(org_b)
            token_3 = switch_resp.cookies.get(SESSION_COOKIE_NAME)
            assert token_3 and token_3 != token_2

            # Cross-user session revocation returns 404
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as u2:
                u2_csrf = await obtain_csrf_header(u2)
                u2_login = await u2.post(
                    "/api/v1/auth/login",
                    headers=u2_csrf,
                    json={"email": email_2, "password": "CorrectHorseBatteryStaple!9"},
                )
                assert u2_login.status_code == 200
                u2_session_id = u2_login.json()["session_id"]

                cross_revoke = await client.post(
                    f"/api/v1/auth/sessions/{u2_session_id}/revoke",
                    headers=csrf,
                )
                assert cross_revoke.status_code == 404

            # Logout revokes token_3 and subsequent /me returns 401
            logout_resp = await client.post("/api/v1/auth/logout", headers=csrf)
            assert logout_resp.status_code == 204
            async with httpx.AsyncClient(
                transport=transport,
                base_url="http://testserver",
                cookies={SESSION_COOKIE_NAME: token_3},
            ) as logged_out_client:
                after_logout = await logged_out_client.get("/api/v1/me")
                assert after_logout.status_code == 401
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b, org_unjoined], [user_1, user_2])
        await close_loop_pools()
