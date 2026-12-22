"""DB-backed integration tests for single-use invite and password-reset tokens."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from apps.identity.security import hash_password, hash_token
from apps.identity.tokens import create_invitation, issue_password_reset_token
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_identity_tokens_password_reset_single_use_and_revokes_sessions() -> None:
    """Verify generic reset response, hashed single-use token, and session revocation."""
    org_id = uuid.uuid4()
    user_id = uuid.uuid4()
    email = f"reset+{org_id.hex[:6]}@example.com"
    unknown_email = f"nobody+{org_id.hex[:6]}@example.com"
    old_pw = "OldStrongPass!123"
    new_pw = "NewStrongPass!456"
    pw_hash = await hash_password(old_pw)

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Reset Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"reset-{org_id.hex[:6]}"),
                )
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Reset User', %s, true, false, '', now(), now())",
                    (user_id, email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (uuid.uuid4(), org_id, user_id),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)

            # Log in first to obtain an active session
            login_resp = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": old_pw},
            )
            assert login_resp.status_code == 200

            # Generic response parity between unknown and known emails
            req_unknown = await client.post(
                "/api/v1/auth/password-reset-requests",
                headers=csrf,
                json={"email": unknown_email},
            )
            req_known = await client.post(
                "/api/v1/auth/password-reset-requests",
                headers=csrf,
                json={"email": email},
            )
            assert req_unknown.status_code == 202
            assert req_known.status_code == 202
            assert req_unknown.json() == req_known.json()

        # Issue a reset token through the service to verify single-use consumption & replay
        async with acquire_connection() as conn:
            async with conn.transaction():
                issued = await issue_password_reset_token(conn, email=email)
        assert issued is not None
        token_id, raw_token = issued

        async with acquire_connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT token_hash FROM identity_token WHERE id = %s",
                    (token_id,),
                )
                row = await cur.fetchone()
        assert row is not None and row[0] == hash_token(raw_token)

        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)

            # Confirm reset succeeds once
            confirm_resp = await client.post(
                "/api/v1/auth/password-resets",
                headers=csrf,
                json={"token": raw_token, "new_password": new_pw},
            )
            assert confirm_resp.status_code == 204

            # Replaying the same reset token fails with 409
            replay_resp = await client.post(
                "/api/v1/auth/password-resets",
                headers=csrf,
                json={"token": raw_token, "new_password": "AnotherPass!789"},
            )
            assert replay_resp.status_code == 409

            # Old password no longer works; new password works
            old_login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": old_pw},
            )
            assert old_login.status_code == 401

            new_login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": new_pw},
            )
            assert new_login.status_code == 200

        # Active sessions from before the reset must be revoked
        async with acquire_connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT COUNT(*) FROM identity_session "
                    "WHERE user_id = %s AND revoked_at IS NULL",
                    (user_id,),
                )
                count_row = await cur.fetchone()
        # Only the new post-reset login session should be active
        assert count_row is not None and count_row[0] == 1
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s "
                    "OR bucket_key LIKE %s",
                    (f"%{email}%", f"%{unknown_email}%"),
                )
            await cleanup_test_tenants(conn, [org_id], [user_id])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_identity_tokens_invite_accept_and_replay_guard() -> None:
    """Verify invitation-only registration, expiry check, and replay protection."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    invitee_email = f"invitee+{org_a.hex[:6]}@example.com"
    expired_email = f"expired+{org_a.hex[:6]}@example.com"
    created_user_id: uuid.UUID | None = None

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Invite Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Invite Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"inva-{org_a.hex[:6]}", org_b, f"invb-{org_b.hex[:6]}"),
                )
                _, raw_invite_a = await create_invitation(conn, org_id=org_a, email=invitee_email)
                _, raw_invite_b = await create_invitation(conn, org_id=org_b, email=invitee_email)
                expired_id, raw_expired = await create_invitation(
                    conn, org_id=org_a, email=expired_email, ttl_seconds=60
                )
                past = datetime.now(UTC) - timedelta(minutes=5)
                await conn.execute(
                    "UPDATE identity_token SET expires_at = %s WHERE invite_id = %s",
                    (past, expired_id),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)

            # Expired invite rejected with 409
            exp_resp = await client.post(
                "/api/v1/auth/invitations/accept",
                headers=csrf,
                json={
                    "token": raw_expired,
                    "full_name": "Expired User",
                    "password": "InvitedPassword!99",
                },
            )
            assert exp_resp.status_code == 409

            # Accept invite A creates user + membership + session
            accept_a = await client.post(
                "/api/v1/auth/invitations/accept",
                headers=csrf,
                json={
                    "token": raw_invite_a,
                    "full_name": "Invited Synth",
                    "password": "InvitedPassword!99",
                },
            )
            assert accept_a.status_code == 201
            body_a = accept_a.json()
            created_user_id = uuid.UUID(body_a["user"]["id"])
            assert body_a["active_org_id"] == str(org_a)

            # Replay invite A fails with 409
            replay_a = await client.post(
                "/api/v1/auth/invitations/accept",
                headers=csrf,
                json={
                    "token": raw_invite_a,
                    "full_name": "Invited Synth",
                    "password": "InvitedPassword!99",
                },
            )
            assert replay_a.status_code == 409

            # Accepting invite B for existing user with WRONG password fails 401 and keeps token
            bad_pw_b = await client.post(
                "/api/v1/auth/invitations/accept",
                headers=csrf,
                json={
                    "token": raw_invite_b,
                    "full_name": "Invited Synth",
                    "password": "WrongPassword!00",
                },
            )
            assert bad_pw_b.status_code == 401

            # Accepting invite B with correct existing password joins Org B
            ok_b = await client.post(
                "/api/v1/auth/invitations/accept",
                headers=csrf,
                json={
                    "token": raw_invite_b,
                    "full_name": "Invited Synth",
                    "password": "InvitedPassword!99",
                },
            )
            assert ok_b.status_code == 201
            assert len(ok_b.json()["memberships"]) == 2
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM identity_token WHERE email = ANY(%s)",
                    ([invitee_email, expired_email],),
                )
            await cleanup_test_tenants(
                conn, [org_a, org_b], [created_user_id] if created_user_id else []
            )
        await close_loop_pools()
