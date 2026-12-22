"""DB-backed integration tests for versioned, immutable org configuration revisions."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import httpx
import psycopg
import pytest

from apps.identity.mfa import compute_totp, generate_totp_secret
from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_config_revision_draft_publish_and_immutability() -> None:
    """Verify schema validation, If-Match draft edits, publish freeze, and DB immutability."""
    org_id = uuid.uuid4()
    admin_user = uuid.uuid4()
    emp_user = uuid.uuid4()
    m_admin = uuid.uuid4()
    m_emp = uuid.uuid4()
    admin_email = f"cfgadm+{org_id.hex[:6]}@example.com"
    emp_email = f"cfgemp+{org_id.hex[:6]}@example.com"
    pw = "ConfigPass!123"
    pw_hash = await hash_password(pw)
    mfa_secret = generate_totp_secret()
    today = datetime.now(UTC).date()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Config Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"cfg-{org_id.hex[:6]}"),
                )
                versions = await seed_default_role_templates(conn, org_id)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Cfg Admin', %s, true, true, %s, now(), now()), "
                    "(%s, %s, 'Cfg Emp', %s, true, false, '', now(), now())",
                    (admin_user, admin_email, pw_hash, mfa_secret, emp_user, emp_email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (m_admin, org_id, admin_user, m_emp, org_id, emp_user),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES "
                    "(%s, %s, %s, %s, %s, now()), "
                    "(%s, %s, %s, %s, %s, now())",
                    (
                        uuid.uuid4(), org_id, m_admin, versions["system_admin"], today,
                        uuid.uuid4(), org_id, m_emp, versions["employee"], today,
                    ),
                )

        transport = httpx.ASGITransport(app=application)

        # Employee denied config endpoints
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as emp_c:
            e_csrf = await obtain_csrf_header(emp_c)
            await emp_c.post(
                "/api/v1/auth/login",
                headers=e_csrf,
                json={"email": emp_email, "password": pw},
            )
            denied_get = await emp_c.get(f"/api/v1/orgs/{org_id}/settings/config-revisions")
            assert denied_get.status_code == 403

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

            # Invalid IANA timezone rejected with 422
            bad_tz = await client.post(
                f"/api/v1/orgs/{org_id}/settings/config-revisions",
                headers=csrf,
                json={
                    "settings_payload": {
                        "display_name": "Acme Corp",
                        "timezone": "Mars/Olympus",
                        "attendance_punch_mode": "two_punch",
                    }
                },
            )
            assert bad_tz.status_code == 422

            # Create draft rev 1
            draft_resp = await client.post(
                f"/api/v1/orgs/{org_id}/settings/config-revisions",
                headers=csrf,
                json={
                    "settings_payload": {
                        "display_name": "Acme Corp",
                        "timezone": "America/Chicago",
                        "attendance_punch_mode": "two_punch",
                        "enabled_modules": ["people", "attendance", "leave"],
                    }
                },
            )
            assert draft_resp.status_code == 201
            rev_id = draft_resp.json()["id"]
            assert draft_resp.json()["revision_number"] == 1
            assert draft_resp.json()["version"] == 1

            # Update draft with valid If-Match="1" -> version becomes 2
            patch_ok = await client.patch(
                f"/api/v1/orgs/{org_id}/settings/config-revisions/{rev_id}",
                headers={**csrf, "If-Match": '"1"'},
                json={
                    "settings_payload": {
                        "display_name": "Acme Corp Global",
                        "timezone": "America/New_York",
                        "attendance_punch_mode": "four_punch",
                        "enabled_modules": ["people", "attendance", "leave", "compensation"],
                    }
                },
            )
            assert patch_ok.status_code == 200
            assert patch_ok.json()["version"] == 2

            # Stale If-Match="1" rejected with 412
            patch_stale = await client.patch(
                f"/api/v1/orgs/{org_id}/settings/config-revisions/{rev_id}",
                headers={**csrf, "If-Match": '"1"'},
                json={
                    "settings_payload": {
                        "display_name": "Stale",
                        "timezone": "UTC",
                        "attendance_punch_mode": "two_punch",
                    }
                },
            )
            assert patch_stale.status_code == 412

            # Publish rev 1
            pub_resp = await client.post(
                f"/api/v1/orgs/{org_id}/settings/config-revisions/{rev_id}/publish",
                headers={**csrf, "If-Match": '"2"'},
                json={"effective_date": today.isoformat()},
            )
            assert pub_resp.status_code == 200
            assert pub_resp.json()["status"] == "published"

            # Subsequent HTTP PATCH on published revision rejected with 409
            patch_pub = await client.patch(
                f"/api/v1/orgs/{org_id}/settings/config-revisions/{rev_id}",
                headers={**csrf, "If-Match": '"3"'},
                json={
                    "settings_payload": {
                        "display_name": "Mutated",
                        "timezone": "UTC",
                        "attendance_punch_mode": "two_punch",
                    }
                },
            )
            assert patch_pub.status_code == 409
            assert patch_pub.json()["code"] == "revision_immutable"

            # /context reflects published config revision
            ctx_resp = await client.get(f"/api/v1/orgs/{org_id}/context")
            assert ctx_resp.status_code == 200
            assert ctx_resp.json()["config_revision"]["revision_number"] == 1
            assert "compensation" in ctx_resp.json()["enabled_modules"]

        # Direct SQL UPDATE or DELETE on published revision blocked by PostgreSQL trigger
        async with acquire_connection() as conn:
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_id)
                    await conn.execute(
                        "UPDATE tenancy_org_config_revision "
                        "SET settings_payload = '{\"display_name\":\"Hacked\"}'::jsonb "
                        "WHERE id = %s",
                        (uuid.UUID(rev_id),),
                    )
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_id)
                    await conn.execute(
                        "DELETE FROM tenancy_org_config_revision WHERE id = %s",
                        (uuid.UUID(rev_id),),
                    )
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s",
                    (f"%{admin_user}%",),
                )
            await cleanup_test_tenants(conn, [org_id], [admin_user, emp_user])
        await close_loop_pools()
