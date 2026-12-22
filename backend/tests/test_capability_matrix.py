"""DB-backed integration tests for default-deny capability matrix and scope evaluation."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.tenancy.policies import (
    authorize_action,
    load_effective_actor_context,
    seed_default_role_templates,
)
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_capability_matrix_default_deny_six_roles_and_scopes() -> None:
    """Verify default-deny, 6-role matrix, audit split, scope checks, and self-approval ban."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    users = [uuid.uuid4() for _ in range(7)]
    m_emp, m_sr, m_lead, m_hr, m_fin, m_adm, m_nogrant = [uuid.uuid4() for _ in range(7)]
    m_other_team = uuid.uuid4()
    team_1 = uuid.uuid4()
    team_2 = uuid.uuid4()
    today = datetime.now(UTC).date()
    pw = "MatrixStrongPass!1"
    pw_hash = await hash_password(pw)

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Matrix Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Matrix Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"mx-a-{org_a.hex[:6]}", org_b, f"mx-b-{org_b.hex[:6]}"),
                )
                versions_a = await seed_default_role_templates(conn, org_a)
                await seed_default_role_templates(conn, org_b)

                for idx, uid in enumerate(users):
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, false, '', now(), now())",
                        (uid, f"mx{idx}+{org_a.hex[:6]}@example.com", f"Actor {idx}", pw_hash),
                    )

                memberships = [
                    (m_emp, org_a, users[0], False),
                    (m_sr, org_a, users[1], False),
                    (m_lead, org_a, users[2], False),
                    (m_hr, org_a, users[3], False),
                    (m_fin, org_a, users[4], False),
                    (m_adm, org_a, users[5], True),
                    (m_nogrant, org_a, users[6], False),
                    (m_other_team, org_b, users[0], False),
                ]
                for mid, oid, uid, is_admin in memberships:
                    await set_tenant_context(conn, org_id=oid)
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', %s, 1, now(), now())",
                        (mid, oid, uid, is_admin),
                    )
                await set_tenant_context(conn, org_id=org_a)

                await conn.execute(
                    "INSERT INTO tenancy_team (id, org_id, department_id, name, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, NULL, 'Squad One', now(), now()), "
                    "(%s, %s, NULL, 'Squad Two', now(), now())",
                    (team_1, org_a, team_2, org_a),
                )
                # Lead + Emp in Squad One; HR in Squad Two
                await conn.execute(
                    "INSERT INTO tenancy_team_assignment (id, org_id, membership_id, team_id, "
                    "is_primary, effective_from, created_at, updated_at) VALUES "
                    "(%s, %s, %s, %s, true, %s, now(), now()), "
                    "(%s, %s, %s, %s, true, %s, now(), now()), "
                    "(%s, %s, %s, %s, true, %s, now(), now())",
                    (
                        uuid.uuid4(), org_a, m_lead, team_1, today,
                        uuid.uuid4(), org_a, m_emp, team_1, today,
                        uuid.uuid4(), org_a, m_hr, team_2, today,
                    ),
                )
                # Senior supervises m_emp (not m_hr)
                await conn.execute(
                    "INSERT INTO tenancy_supervision_assignment "
                    "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                    "effective_from, created_at, updated_at) VALUES "
                    "(%s, %s, %s, %s, %s, now(), now())",
                    (uuid.uuid4(), org_a, m_sr, m_emp, today),
                )

                role_bindings = [
                    (m_emp, "employee"),
                    (m_sr, "senior"),
                    (m_lead, "team_lead"),
                    (m_hr, "hr_manager"),
                    (m_fin, "finance_manager"),
                    (m_adm, "system_admin"),
                ]
                for mid, slug in role_bindings:
                    await conn.execute(
                        "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                        "role_version_id, effective_from, created_at) VALUES "
                        "(%s, %s, %s, %s, %s, now())",
                        (uuid.uuid4(), org_a, mid, versions_a[slug], today),
                    )

                # Expired and revoked grants for m_nogrant must NOT grant access
                await conn.execute(
                    "INSERT INTO tenancy_capability_grant (id, org_id, membership_id, "
                    "capability, scope, effective_from, effective_to, revoked_at, created_at) "
                    "VALUES "
                    "(%s, %s, %s, 'audit.admin.read', 'org', %s, %s, NULL, now()), "
                    "(%s, %s, %s, 'leave.read', 'org', %s, NULL, now(), now())",
                    (
                        uuid.uuid4(), org_a, m_nogrant,
                        date(2020, 1, 1), today - timedelta(days=1),
                        uuid.uuid4(), org_a, m_nogrant, today,
                    ),
                )

            ctx_nogrant = await load_effective_actor_context(conn, org_id=org_a, user_id=users[6])
            ctx_emp = await load_effective_actor_context(conn, org_id=org_a, user_id=users[0])
            ctx_sr = await load_effective_actor_context(conn, org_id=org_a, user_id=users[1])
            ctx_lead = await load_effective_actor_context(conn, org_id=org_a, user_id=users[2])
            ctx_hr = await load_effective_actor_context(conn, org_id=org_a, user_id=users[3])
            ctx_fin = await load_effective_actor_context(conn, org_id=org_a, user_id=users[4])
            ctx_adm = await load_effective_actor_context(conn, org_id=org_a, user_id=users[5])

        assert ctx_nogrant is not None and ctx_nogrant.capabilities == {}
        assert authorize_action(ctx_nogrant, "leave.read", subject_membership_id=m_nogrant) is False

        # Employee: self only, no approvals, no admin/finance audit
        assert ctx_emp is not None
        assert authorize_action(ctx_emp, "leave.read", subject_membership_id=m_emp) is True
        assert authorize_action(ctx_emp, "leave.read", subject_membership_id=m_sr) is False
        assert authorize_action(ctx_emp, "audit.admin.read") is False
        assert authorize_action(ctx_emp, "audit.finance.read") is False

        # Senior: assigned junior allowed, non-junior denied
        assert ctx_sr is not None
        assert authorize_action(ctx_sr, "leave.read", subject_membership_id=m_emp) is True
        assert authorize_action(ctx_sr, "leave.read", subject_membership_id=m_hr) is False

        # Team Lead: Squad One member allowed, Squad Two member denied, self-approval denied
        assert ctx_lead is not None
        assert (
            authorize_action(
                ctx_lead,
                "leave.review",
                subject_membership_id=m_emp,
                subject_team_ids=(team_1,),
                is_approval=True,
            )
            is True
        )
        assert (
            authorize_action(
                ctx_lead,
                "leave.review",
                subject_membership_id=m_hr,
                subject_team_ids=(team_2,),
                is_approval=True,
            )
            is False
        )
        assert (
            authorize_action(
                ctx_lead,
                "leave.review",
                subject_membership_id=m_lead,
                subject_team_ids=(team_1,),
                is_approval=True,
            )
            is False
        )

        # HR Manager: org scope on HR/leave/recruitment, denied payroll & audits, no self-approval
        assert ctx_hr is not None
        assert authorize_action(ctx_hr, "recruitment.manage") is True
        assert authorize_action(ctx_hr, "compensation.payroll.manage") is False
        assert authorize_action(ctx_hr, "audit.admin.read") is False
        assert authorize_action(ctx_hr, "audit.finance.read") is False
        assert (
            authorize_action(
                ctx_hr, "leave.review", subject_membership_id=m_hr, is_approval=True
            )
            is False
        )

        # Finance Manager: finance audit + payroll, denied admin audit + recruitment
        assert ctx_fin is not None
        assert authorize_action(ctx_fin, "audit.finance.read") is True
        assert authorize_action(ctx_fin, "compensation.payroll.manage") is True
        assert authorize_action(ctx_fin, "audit.admin.read") is False
        assert authorize_action(ctx_fin, "recruitment.manage") is False

        # System Admin: admin audit + roles/settings/billing + own pay, denied finance audit & HR
        assert ctx_adm is not None
        assert authorize_action(ctx_adm, "audit.admin.read") is True
        assert authorize_action(ctx_adm, "admin.roles.manage") is True
        assert (
            authorize_action(ctx_adm, "compensation.own.read", subject_membership_id=m_adm)
            is True
        )
        assert authorize_action(ctx_adm, "audit.finance.read") is False
        assert authorize_action(ctx_adm, "leave.review", subject_membership_id=m_emp) is False
        assert authorize_action(ctx_adm, "compensation.payroll.manage") is False

        # HTTP /orgs/{org_id}/context parity and non-member isolation (404)
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)
            login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": f"mx5+{org_a.hex[:6]}@example.com", "password": pw},
            )
            assert login.status_code == 200

            ctx_resp = await client.get(f"/api/v1/orgs/{org_a}/context")
            assert ctx_resp.status_code == 200
            caps = ctx_resp.json()["capabilities"]
            assert caps["audit.admin.read"] == "org"
            assert "audit.finance.read" not in caps

            cross_resp = await client.get(f"/api/v1/orgs/{org_b}/context")
            assert cross_resp.status_code == 404
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], users)
        await close_loop_pools()
