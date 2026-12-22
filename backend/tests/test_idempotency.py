"""DB-backed integration tests for transactional idempotency reservations."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import httpx
import pytest

from apps.identity.mfa import compute_totp, generate_totp_secret
from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.idempotency import compute_request_hash, reserve_idempotency
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_idempotency_replay_mismatch_and_actor_isolation() -> None:
    """Verify exact replay, 409 payload mismatch, in-progress collision, and actor isolation."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    user_1 = uuid.uuid4()
    user_2 = uuid.uuid4()
    m_a1 = uuid.uuid4()
    m_a2 = uuid.uuid4()
    m_b1 = uuid.uuid4()
    email_1 = f"idemp1+{org_a.hex[:6]}@example.com"
    email_2 = f"idemp2+{org_a.hex[:6]}@example.com"
    pw = "IdempotencyPass!1"
    pw_hash = await hash_password(pw)
    mfa_secret = generate_totp_secret()
    today = datetime.now(UTC).date()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Idemp Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Idemp Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"idma-{org_a.hex[:6]}", org_b, f"idmb-{org_b.hex[:6]}"),
                )
                vers_a = await seed_default_role_templates(conn, org_a)
                vers_b = await seed_default_role_templates(conn, org_b)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Idemp Admin 1', %s, true, true, %s, now(), now()), "
                    "(%s, %s, 'Idemp Admin 2', %s, true, true, %s, now(), now())",
                    (
                        user_1, email_1, pw_hash, mfa_secret,
                        user_2, email_2, pw_hash, mfa_secret,
                    ),
                )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now()), "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (m_a1, org_a, user_1, m_a2, org_a, user_2),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES "
                    "(%s, %s, %s, %s, %s, now()), "
                    "(%s, %s, %s, %s, %s, now())",
                    (
                        uuid.uuid4(), org_a, m_a1, vers_a["system_admin"], today,
                        uuid.uuid4(), org_a, m_a2, vers_a["system_admin"], today,
                    ),
                )
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (m_b1, org_b, user_1),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES "
                    "(%s, %s, %s, %s, %s, now())",
                    (uuid.uuid4(), org_b, m_b1, vers_b["system_admin"], today),
                )

        transport = httpx.ASGITransport(app=application)
        role_payload = {
            "slug": "idemp_role",
            "name": "Idemp Role",
            "capabilities": {"employees.directory.read": "org"},
        }

        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)
            await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email_1, "password": pw},
            )
            await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": compute_totp(mfa_secret)},
            )

            # 1. First request with Idempotency-Key creates role
            first = await client.post(
                f"/api/v1/orgs/{org_a}/settings/roles",
                headers={**csrf, "Idempotency-Key": "key-role-1"},
                json=role_payload,
            )
            assert first.status_code == 201
            first_body = first.json()

            # 2. Identical replay returns exact cached 201 without duplicate DB/audit rows
            replay = await client.post(
                f"/api/v1/orgs/{org_a}/settings/roles",
                headers={**csrf, "Idempotency-Key": "key-role-1"},
                json=role_payload,
            )
            assert replay.status_code == 201
            assert replay.json() == first_body

            # 3. Same key with different payload returns 409 idempotency_key_reused
            mismatch = await client.post(
                f"/api/v1/orgs/{org_a}/settings/roles",
                headers={**csrf, "Idempotency-Key": "key-role-1"},
                json={
                    "slug": "idemp_role_other",
                    "name": "Other Role",
                    "capabilities": {"audit.admin.read": "org"},
                },
            )
            assert mismatch.status_code == 409
            assert mismatch.json()["code"] == "idempotency_key_reused"

            # 4. Same key in Org B for same user succeeds independently
            await client.post(
                "/api/v1/auth/switch-org",
                headers=csrf,
                json={"org_id": str(org_b)},
            )
            await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": compute_totp(mfa_secret)},
            )
            org_b_resp = await client.post(
                f"/api/v1/orgs/{org_b}/settings/roles",
                headers={**csrf, "Idempotency-Key": "key-role-1"},
                json=role_payload,
            )
            assert org_b_resp.status_code == 201
            assert org_b_resp.json()["template_id"] != first_body["template_id"]

        # 5. Concurrent in-progress collision detection & single audit event check
        async with acquire_connection() as conn:
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT COUNT(*) FROM platform_audit_event "
                        "WHERE org_id = %s AND action = 'role_template.created'",
                        (org_a,),
                    )
                    cnt = (await cur.fetchone())[0]  # type: ignore[index]
                    assert cnt == 1

                r_hash = compute_request_hash({"step": 1})
                r1 = await reserve_idempotency(
                    conn,
                    org_id=org_a,
                    actor_membership_id=m_a2,
                    command_name="test.cmd",
                    idempotency_key="inflight-key",
                    request_hash=r_hash,
                )
                assert r1.outcome == "acquired"
                r2 = await reserve_idempotency(
                    conn,
                    org_id=org_a,
                    actor_membership_id=m_a2,
                    command_name="test.cmd",
                    idempotency_key="inflight-key",
                    request_hash=r_hash,
                )
                assert r2.outcome == "in_progress"
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s "
                    "OR bucket_key LIKE %s",
                    (f"%{user_1}%", f"%{user_2}%"),
                )
            await cleanup_test_tenants(conn, [org_a, org_b], [user_1, user_2])
        await close_loop_pools()
