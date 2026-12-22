"""DB-backed integration tests for append-only audit persistence and redacted admin projection."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import httpx
import psycopg
import pytest

from apps.identity.mfa import compute_totp, generate_totp_secret
from apps.identity.security import hash_password
from apps.platform.audit import record_audit_event
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_admin_audit_redaction_classification_filter_and_append_only() -> None:
    """Verify append-only audit triggers, redaction, classification filter, and cursor paging."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    admin_user = uuid.uuid4()
    fin_user = uuid.uuid4()
    m_admin = uuid.uuid4()
    m_fin = uuid.uuid4()
    admin_email = f"audadm+{org_a.hex[:6]}@example.com"
    fin_email = f"audfin+{org_a.hex[:6]}@example.com"
    pw = "AuditStrongPass!1"
    pw_hash = await hash_password(pw)
    mfa_secret = generate_totp_secret()
    today = datetime.now(UTC).date()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Audit Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Audit Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"aud-a-{org_a.hex[:6]}", org_b, f"aud-b-{org_b.hex[:6]}"),
                )
                versions = await seed_default_role_templates(conn, org_a)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Audit Admin', %s, true, true, %s, now(), now()), "
                    "(%s, %s, 'Audit Finance', %s, true, false, '', now(), now())",
                    (admin_user, admin_email, pw_hash, mfa_secret, fin_user, fin_email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (m_admin, org_a, admin_user, m_fin, org_a, fin_user),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES "
                    "(%s, %s, %s, %s, %s, now()), "
                    "(%s, %s, %s, %s, %s, now())",
                    (
                        uuid.uuid4(), org_a, m_admin, versions["system_admin"], today,
                        uuid.uuid4(), org_a, m_fin, versions["finance_manager"], today,
                    ),
                )

                # Record a sensitive finance audit event (must NOT leak to admin audit)
                await record_audit_event(
                    conn,
                    org_id=org_a,
                    classification="finance",
                    actor_user_id=fin_user,
                    actor_membership_id=m_fin,
                    effective_capability="compensation.payroll.manage",
                    action="payroll.published",
                    resource_type="payroll_run",
                    resource_id="RUN-1",
                    correlation_id="corr-fin-1",
                    safe_changes={"salary_total": "99999", "bank_iban": "DE893704"},
                )

                # Record an admin event containing sensitive keys that must be redacted
                aud_id = await record_audit_event(
                    conn,
                    org_id=org_a,
                    classification="security",
                    actor_user_id=admin_user,
                    actor_membership_id=m_admin,
                    effective_capability="admin.roles.manage",
                    action="secret_rotated",
                    resource_type="integration",
                    resource_id="INT-1",
                    correlation_id="corr-adm-1",
                    safe_changes={
                        "display_name": "Updated App",
                        "api_secret": "super-secret-value",
                        "nested": {"password_hash": "hash-value", "ok_field": "visible"},
                    },
                )

        # Append-only trigger blocks UPDATE and DELETE
        async with acquire_connection() as conn:
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE platform_audit_event SET action = 'tampered' WHERE id = %s",
                        (aud_id,),
                    )
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "DELETE FROM platform_audit_event WHERE id = %s",
                        (aud_id,),
                    )

        transport = httpx.ASGITransport(app=application)

        # Finance Manager denied /audit/events (admin audit)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as fin_c:
            f_csrf = await obtain_csrf_header(fin_c)
            await fin_c.post(
                "/api/v1/auth/login",
                headers=f_csrf,
                json={"email": fin_email, "password": pw},
            )
            fin_resp = await fin_c.get(f"/api/v1/orgs/{org_a}/audit/events")
            assert fin_resp.status_code == 403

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
            # Trigger an audited role creation
            role_resp = await client.post(
                f"/api/v1/orgs/{org_a}/settings/roles",
                headers={**csrf, "X-Request-ID": "req-audit-corr-1"},
                json={
                    "slug": "ops_auditor",
                    "name": "Ops Auditor",
                    "capabilities": {"audit.admin.read": "org"},
                },
            )
            assert role_resp.status_code == 201

            # Page 1 with limit=1
            page1 = await client.get(f"/api/v1/orgs/{org_a}/audit/events?limit=1")
            assert page1.status_code == 200
            p1_body = page1.json()
            assert len(p1_body["items"]) == 1
            assert p1_body["items"][0]["action"] == "role_template.created"
            assert p1_body["items"][0]["correlation_id"] == "req-audit-corr-1"
            assert p1_body["next_cursor"]

            # Page 2 returns the security event with redacted fields; excludes finance event
            page2 = await client.get(
                f"/api/v1/orgs/{org_a}/audit/events?limit=10&cursor={p1_body['next_cursor']}"
            )
            assert page2.status_code == 200
            p2_items = page2.json()["items"]
            assert len(p2_items) == 1
            sec_ev = p2_items[0]
            assert sec_ev["action"] == "secret_rotated"
            assert sec_ev["safe_changes"]["api_secret"] == "[REDACTED]"
            assert sec_ev["safe_changes"]["nested"]["password_hash"] == "[REDACTED]"
            assert sec_ev["safe_changes"]["nested"]["ok_field"] == "visible"
            assert "super-secret-value" not in page2.text
            assert "payroll.published" not in page2.text

            # Cross-org audit read returns 404
            cross_resp = await client.get(f"/api/v1/orgs/{org_b}/audit/events")
            assert cross_resp.status_code == 404
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s",
                    (f"%{admin_user}%",),
                )
            await cleanup_test_tenants(conn, [org_a, org_b], [admin_user, fin_user])
        await close_loop_pools()
