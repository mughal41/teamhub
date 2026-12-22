"""DB-backed integration tests for delegation ceilings and protected grant mutation."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import httpx
import pytest

from apps.identity.mfa import compute_totp, generate_totp_secret
from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_delegation_ceiling_prevents_escalation_self_grant_and_stale_write() -> None:
    """Enforce step-up, delegation ceilings, self-grant ban, If-Match, and revocation."""
    org_id = uuid.uuid4()
    admin_user = uuid.uuid4()
    target_user = uuid.uuid4()
    m_admin = uuid.uuid4()
    m_target = uuid.uuid4()
    admin_email = f"deladmin+{org_id.hex[:6]}@example.com"
    target_email = f"deltarget+{org_id.hex[:6]}@example.com"
    pw = "DelegationPass!123"
    pw_hash = await hash_password(pw)
    mfa_secret = generate_totp_secret()
    today = datetime.now(UTC).date()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Delegation Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"del-{org_id.hex[:6]}"),
                )
                versions = await seed_default_role_templates(conn, org_id)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Admin Actor', %s, true, true, %s, now(), now()), "
                    "(%s, %s, 'Target Actor', %s, true, false, '', now(), now())",
                    (
                        admin_user, admin_email, pw_hash, mfa_secret,
                        target_user, target_email, pw_hash,
                    ),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (m_admin, org_id, admin_user, m_target, org_id, target_user),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES "
                    "(%s, %s, %s, %s, %s, now()), "
                    "(%s, %s, %s, %s, %s, now())",
                    (
                        uuid.uuid4(), org_id, m_admin, versions["system_admin"], today,
                        uuid.uuid4(), org_id, m_target, versions["employee"], today,
                    ),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)
            login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": admin_email, "password": pw},
            )
            assert login.status_code == 200

            # 1. Creating role without fresh step-up blocked
            no_step = await client.post(
                f"/api/v1/orgs/{org_id}/settings/roles",
                headers=csrf,
                json={
                    "slug": "helpdesk_sub",
                    "name": "Helpdesk",
                    "capabilities": {"employees.directory.read": "org"},
                },
            )
            assert no_step.status_code == 403
            assert no_step.json()["code"] == "step_up_required"

            # Perform fresh step-up
            step_up = await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": compute_totp(mfa_secret)},
            )
            assert step_up.status_code == 200

            # 2. Cannot create custom role escaping System Admin ceiling (e.g. payroll / fin audit)
            escape_role = await client.post(
                f"/api/v1/orgs/{org_id}/settings/roles",
                headers=csrf,
                json={
                    "slug": "shadow_finance",
                    "name": "Shadow Finance",
                    "capabilities": {
                        "audit.finance.read": "org",
                        "compensation.payroll.manage": "org",
                    },
                },
            )
            assert escape_role.status_code == 403
            assert escape_role.json()["code"] == "delegation_ceiling_exceeded"

            # 3. Valid custom role within System Admin ceiling succeeds
            ok_role = await client.post(
                f"/api/v1/orgs/{org_id}/settings/roles",
                headers=csrf,
                json={
                    "slug": "audit_viewer",
                    "name": "Audit Viewer",
                    "capabilities": {
                        "audit.admin.read": "org",
                        "employees.directory.read": "org",
                    },
                },
            )
            assert ok_role.status_code == 201
            custom_version_id = ok_role.json()["version_id"]

            # 4. Self-grant forbidden
            self_grant = await client.post(
                f"/api/v1/orgs/{org_id}/settings/grants",
                headers=csrf,
                json={
                    "membership_id": str(m_admin),
                    "capability": "audit.admin.read",
                    "scope": "org",
                },
            )
            assert self_grant.status_code == 403
            assert self_grant.json()["code"] == "self_grant_forbidden"

            # 5. Granting out-of-ceiling capability to target forbidden
            bad_grant = await client.post(
                f"/api/v1/orgs/{org_id}/settings/grants",
                headers=csrf,
                json={
                    "membership_id": str(m_target),
                    "capability": "audit.finance.read",
                    "scope": "org",
                },
            )
            assert bad_grant.status_code == 403
            assert bad_grant.json()["code"] == "delegation_ceiling_exceeded"

            # 6. Stale If-Match rejected with 412
            stale_grant = await client.post(
                f"/api/v1/orgs/{org_id}/settings/grants",
                headers={**csrf, "If-Match": '"99"'},
                json={
                    "membership_id": str(m_target),
                    "role_version_id": custom_version_id,
                },
            )
            assert stale_grant.status_code == 412

            # 7. Valid grant with matching If-Match="1" succeeds
            ok_grant = await client.post(
                f"/api/v1/orgs/{org_id}/settings/grants",
                headers={**csrf, "If-Match": '"1"'},
                json={
                    "membership_id": str(m_target),
                    "role_version_id": custom_version_id,
                },
            )
            assert ok_grant.status_code == 201
            grant_id = ok_grant.json()["grant_id"]
            assert ok_grant.json()["membership_version"] == 2

        # Verify target user now holds audit.admin.read, then revoke and verify immediate removal
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as t_client:
            t_csrf = await obtain_csrf_header(t_client)
            t_login = await t_client.post(
                "/api/v1/auth/login",
                headers=t_csrf,
                json={"email": target_email, "password": pw},
            )
            assert t_login.status_code == 200
            ctx_before = await t_client.get(f"/api/v1/orgs/{org_id}/context")
            assert ctx_before.status_code == 200
            assert ctx_before.json()["capabilities"]["audit.admin.read"] == "org"

        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)
            await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": admin_email, "password": pw},
            )
            await client.post(
                "/api/v1/auth/step-up",
                headers=csrf,
                json={"code": compute_totp(mfa_secret)},
            )
            revoke_resp = await client.post(
                f"/api/v1/orgs/{org_id}/settings/grants/{grant_id}/revoke",
                headers=csrf,
                json={"kind": "role"},
            )
            assert revoke_resp.status_code == 204

        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as t_client:
            t_csrf = await obtain_csrf_header(t_client)
            await t_client.post(
                "/api/v1/auth/login",
                headers=t_csrf,
                json={"email": target_email, "password": pw},
            )
            ctx_after = await t_client.get(f"/api/v1/orgs/{org_id}/context")
            assert ctx_after.status_code == 200
            assert "audit.admin.read" not in ctx_after.json()["capabilities"]
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s "
                    "OR bucket_key LIKE %s",
                    (f"%{admin_email}%", f"%{admin_user}%"),
                )
            await cleanup_test_tenants(conn, [org_id], [admin_user, target_user])
        await close_loop_pools()
