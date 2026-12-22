"""DB-backed integration tests for TOTP MFA enrollment and step-up verification."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from apps.identity.mfa import compute_totp
from apps.identity.security import hash_password
from apps.identity.sessions import SESSION_COOKIE_NAME
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_step_up_mfa_enrollment_freshness_and_privileged_gate() -> None:
    """Verify MFA enrollment, stale step-up rejection, fresh step-up rotation, and gate pass."""
    org_id = uuid.uuid4()
    user_id = uuid.uuid4()
    email = f"mfa+{org_id.hex[:6]}@example.com"
    pw = "MfaStrongPass!123"
    pw_hash = await hash_password(pw)

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'MFA Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"mfa-{org_id.hex[:6]}"),
                )
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'MFA Admin', %s, true, false, '', now(), now())",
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
            login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": pw},
            )
            assert login.status_code == 200

            # Step-up before MFA enrollment fails with 403 mfa_not_enrolled
            not_enrolled = await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": "123456"},
            )
            assert not_enrolled.status_code == 403
            assert not_enrolled.json()["code"] == "mfa_not_enrolled"

            # Setup MFA secret
            setup = await client.post("/api/v1/auth/mfa/setup", headers=csrf)
            assert setup.status_code == 200
            secret = setup.json()["secret"]

            # Wrong code rejected
            bad_enable = await client.post(
                "/api/v1/auth/mfa/enable",
                headers=csrf,
                json={"secret": secret, "code": "000000"},
            )
            assert bad_enable.status_code == 422

            # Valid TOTP code enables MFA and marks session verified
            enable = await client.post(
                "/api/v1/auth/mfa/enable",
                headers=csrf,
                json={"secret": secret, "code": compute_totp(secret)},
            )
            assert enable.status_code == 200
            assert enable.json()["mfa_enabled"] is True

            # Backdate mfa_verified_at > 5 minutes to simulate stale step-up
            stale_at = datetime.now(UTC) - timedelta(minutes=10)
            async with acquire_connection() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "UPDATE identity_session SET mfa_verified_at = %s WHERE user_id = %s",
                        (stale_at, user_id),
                    )

            # Privileged action must reject stale step-up
            stale_disable = await client.post("/api/v1/auth/mfa/disable", headers=csrf)
            assert stale_disable.status_code == 403
            assert stale_disable.json()["code"] == "step_up_required"

            # Wrong step-up code rejected
            bad_step_up = await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": "000000"},
            )
            assert bad_step_up.status_code == 403
            assert bad_step_up.json()["code"] == "mfa_invalid_code"

            # Valid step-up rotates session token and satisfies privileged gate
            token_before = client.cookies.get(SESSION_COOKIE_NAME)
            step_up = await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": compute_totp(secret)},
            )
            assert step_up.status_code == 200
            token_after = step_up.cookies.get(SESSION_COOKIE_NAME)
            assert token_after and token_after != token_before

            ok_disable = await client.post("/api/v1/auth/mfa/disable", headers=csrf)
            assert ok_disable.status_code == 200
            assert ok_disable.json()["mfa_enabled"] is False
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s",
                    (f"%{user_id}%",),
                )
            await cleanup_test_tenants(conn, [org_id], [user_id])
        await close_loop_pools()
