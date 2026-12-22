"""DB-backed tests for Phase 2 directory scoping, shared counts, and field projections."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from apps.identity.security import hash_password
from apps.platform.cache import scoped_read_cache
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


async def _login(client: httpx.AsyncClient, email: str, password: str) -> dict[str, str]:
    csrf = await obtain_csrf_header(client)
    resp = await client.post(
        "/api/v1/auth/login",
        headers=csrf,
        json={"email": email, "password": password},
    )
    assert resp.status_code == 200
    return await obtain_csrf_header(client)


@pytest.mark.asyncio
async def test_directory_scope_across_two_orgs_roles_filters_and_counts() -> None:
    """Verify list rows, counts, filters, and cache invalidation across two orgs and all roles."""
    scoped_read_cache.clear()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "DirScopePass!1"
    pw_hash = await hash_password(pw)
    today = datetime.now(UTC).date()

    users = {
        "hr": uuid.uuid4(),
        "finance": uuid.uuid4(),
        "admin": uuid.uuid4(),
        "lead": uuid.uuid4(),
        "senior": uuid.uuid4(),
        "emp_team": uuid.uuid4(),
        "emp_other": uuid.uuid4(),
        "emp_self_dir": uuid.uuid4(),
        "beta_hr": uuid.uuid4(),
    }
    emails = {k: f"{k}+{org_a.hex[:5]}@example.com" for k in users}
    mems = {k: uuid.uuid4() for k in users}
    emps = {k: uuid.uuid4() for k in users}

    dept_eng_a = uuid.uuid4()
    dept_fin_a = uuid.uuid4()
    team_core_a = uuid.uuid4()
    team_other_a = uuid.uuid4()
    dept_beta = uuid.uuid4()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                for oid, slug, name in [
                    (org_a, f"dir-a-{org_a.hex[:5]}", "Alpha Co"),
                    (org_b, f"dir-b-{org_b.hex[:5]}", "Beta Co"),
                ]:
                    await conn.execute(
                        "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                        "created_at, updated_at) "
                        "VALUES (%s, %s, %s, 'active', 'UTC', now(), now())",
                        (oid, slug, name),
                    )
                vers_a = await seed_default_role_templates(conn, org_a)
                vers_b = await seed_default_role_templates(conn, org_b)

                for k, uid in users.items():
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, false, '', now(), now())",
                        (uid, emails[k], f"User {k.title()}", pw_hash),
                    )

                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Engineering', 'ENG', now(), now()), "
                    "(%s, %s, 'Finance', 'FIN', now(), now())",
                    (dept_eng_a, org_a, dept_fin_a, org_a),
                )
                await conn.execute(
                    "INSERT INTO tenancy_team "
                    "(id, org_id, department_id, name, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'Core Platform', now(), now()), "
                    "(%s, %s, %s, 'Treasury Ops', now(), now())",
                    (team_core_a, org_a, dept_eng_a, team_other_a, org_a, dept_fin_a),
                )

                role_map_a = {
                    "hr": ("hr_manager", dept_eng_a, team_core_a, False),
                    "finance": ("finance_manager", dept_fin_a, team_other_a, False),
                    "admin": ("system_admin", dept_eng_a, team_core_a, True),
                    "lead": ("team_lead", dept_eng_a, team_core_a, False),
                    "senior": ("senior", dept_eng_a, team_core_a, False),
                    "emp_team": ("employee", dept_eng_a, team_core_a, False),
                    "emp_other": ("employee", dept_fin_a, team_other_a, False),
                    "emp_self_dir": ("employee", dept_eng_a, team_core_a, False),
                }
                for idx, (k, (role_slug, did, tid, is_adm)) in enumerate(
                    role_map_a.items(), start=1
                ):
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', %s, 1, now(), now())",
                        (mems[k], org_a, users[k], is_adm),
                    )
                    await conn.execute(
                        "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                        "role_version_id, effective_from, created_at) "
                        "VALUES (%s, %s, %s, %s, %s, now())",
                        (uuid.uuid4(), org_a, mems[k], vers_a[role_slug], today),
                    )
                    await conn.execute(
                        "INSERT INTO tenancy_team_assignment (id, org_id, membership_id, team_id, "
                        "is_primary, effective_from, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, %s, now(), now())",
                        (uuid.uuid4(), org_a, mems[k], tid, today),
                    )
                    await conn.execute(
                        "INSERT INTO people_employee (id, org_id, membership_id, employee_number, "
                        "full_name, preferred_name, work_email, job_title, department_id, "
                        "primary_team_id, work_model, employment_type, status, hire_date, "
                        "location, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, %s, '', %s, %s, %s, %s, 'hybrid', 'full_time', "
                        "'active', %s, 'Remote', 1, now(), now())",
                        (
                            emps[k],
                            org_a,
                            mems[k],
                            f"EMP-A{idx:03d}",
                            f"Alpha {k}",
                            emails[k],
                            f"Role {role_slug}",
                            did,
                            tid,
                            today - timedelta(days=idx),
                        ),
                    )

                # Grant explicit self-scoped directory read for emp_self_dir
                await conn.execute(
                    "INSERT INTO tenancy_capability_grant (id, org_id, membership_id, "
                    "capability, scope, effective_from, created_at) VALUES "
                    "(%s, %s, %s, 'employees.directory.read', 'self', %s, now())",
                    (uuid.uuid4(), org_a, mems["emp_self_dir"], today),
                )

                # Active supervision: senior -> emp_team; EXPIRED supervision: senior -> emp_other
                await conn.execute(
                    "INSERT INTO tenancy_supervision_assignment (id, org_id, "
                    "supervisor_membership_id, subordinate_membership_id, "
                    "effective_from, effective_to, created_at, updated_at) VALUES "
                    "(%s, %s, %s, %s, %s, NULL, now(), now()), "
                    "(%s, %s, %s, %s, %s, %s, now(), now())",
                    (
                        uuid.uuid4(),
                        org_a,
                        mems["senior"],
                        mems["emp_team"],
                        today - timedelta(days=5),
                        uuid.uuid4(),
                        org_a,
                        mems["senior"],
                        mems["emp_other"],
                        today - timedelta(days=30),
                        today - timedelta(days=1),
                    ),
                )

                # Beta org isolated data
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Beta Dept', 'BETA', now(), now())",
                    (dept_beta, org_b),
                )
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (mems["beta_hr"], org_b, users["beta_hr"]),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, now())",
                    (uuid.uuid4(), org_b, mems["beta_hr"], vers_b["hr_manager"], today),
                )
                await conn.execute(
                    "INSERT INTO people_employee (id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, department_id, "
                    "primary_team_id, work_model, employment_type, status, hire_date, "
                    "location, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'EMP-B001', 'Beta Secret Person', '', %s, 'Beta HR', %s, "
                    "NULL, 'remote', 'full_time', 'active', %s, 'Austin', 1, now(), now())",
                    (emps["beta_hr"], org_b, mems["beta_hr"], emails["beta_hr"], dept_beta, today),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Default Employee gets 403 on directory list & org_b returns 404
            await _login(client, emails["emp_team"], pw)
            assert (await client.get(f"/api/v1/orgs/{org_a}/employees")).status_code == 403
            assert (await client.get(f"/api/v1/orgs/{org_b}/employees")).status_code == 404

            # 2. Explicit self-scoped directory capability returns only own record + count 1
            await _login(client, emails["emp_self_dir"], pw)
            self_dir = await client.get(f"/api/v1/orgs/{org_a}/employees")
            assert self_dir.status_code == 200
            self_body = self_dir.json()
            assert self_body["counts"]["total"] == 1
            assert [i["id"] for i in self_body["items"]] == [str(emps["emp_self_dir"])]
            # Search for coworker leaks 0 rows & 0 counts
            leak_check = await client.get(
                f"/api/v1/orgs/{org_a}/employees", params={"search": "Alpha emp_other"}
            )
            assert leak_check.json()["counts"]["total"] == 0
            assert leak_check.json()["items"] == []

            # 3. Senior sees only self + active supervised junior (expired junior excluded!)
            await _login(client, emails["senior"], pw)
            sen_resp = await client.get(f"/api/v1/orgs/{org_a}/employees")
            assert sen_resp.status_code == 200
            sen_ids = {i["id"] for i in sen_resp.json()["items"]}
            assert sen_ids == {str(emps["senior"]), str(emps["emp_team"])}
            assert sen_resp.json()["counts"]["total"] == 2
            # Search for expired/unassigned emp_other returns empty
            sen_search = await client.get(
                f"/api/v1/orgs/{org_a}/employees", params={"search": "EMP-A007"}
            )
            assert sen_search.json()["counts"]["total"] == 0

            # 4. Team Lead sees only Core Platform team (6) and NOT Treasury (2)
            await _login(client, emails["lead"], pw)
            lead_resp = await client.get(f"/api/v1/orgs/{org_a}/employees")
            assert lead_resp.status_code == 200
            lead_body = lead_resp.json()
            assert lead_body["counts"]["total"] == 6
            assert str(emps["emp_other"]) not in {i["id"] for i in lead_body["items"]}
            # Filter by Finance dept returns 0 rows/counts for Team Lead
            fin_filt = await client.get(
                f"/api/v1/orgs/{org_a}/employees", params={"department_id": str(dept_fin_a)}
            )
            assert fin_filt.json()["counts"]["total"] == 0
            assert fin_filt.json()["items"] == []

            # 5. HR, Finance, Admin see all 8 Alpha rows and zero Beta rows
            for role_key in ("hr", "finance", "admin"):
                await _login(client, emails[role_key], pw)
                r = await client.get(f"/api/v1/orgs/{org_a}/employees", params={"limit": 50})
                assert r.status_code == 200
                body = r.json()
                assert body["counts"]["total"] == 8
                ids = {i["id"] for i in body["items"]}
                assert str(emps["beta_hr"]) not in ids
                assert (await client.get(f"/api/v1/orgs/{org_b}/employees")).status_code == 404

            # 6. Cache invalidation when Team Lead's role is revoked mid-session
            await _login(client, emails["lead"], pw)
            assert (await client.get(f"/api/v1/orgs/{org_a}/employees")).status_code == 200

            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE tenancy_role_grant SET revoked_at = now() "
                        "WHERE org_id = %s AND membership_id = %s",
                        (org_a, mems["lead"]),
                    )
                    await conn.execute(
                        "UPDATE platform_tenant_epoch SET auth_epoch = auth_epoch + 1 "
                        "WHERE org_id = %s",
                        (org_a,),
                    )
            revoked_resp = await client.get(f"/api/v1/orgs/{org_a}/employees")
            assert revoked_resp.status_code == 403
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], list(users.values()))
        await close_loop_pools()


@pytest.mark.asyncio
async def test_employee_projection_enforces_field_boundaries_by_role() -> None:
    """Prove role-specific field projections on detail views with zero sensitive leaks."""
    scoped_read_cache.clear()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "ProjScopePass!1"
    pw_hash = await hash_password(pw)
    today = date(2026, 5, 1)

    actors = {
        "target": uuid.uuid4(),
        "lead": uuid.uuid4(),
        "hr": uuid.uuid4(),
        "finance": uuid.uuid4(),
        "admin": uuid.uuid4(),
        "coworker": uuid.uuid4(),
        "beta_hr": uuid.uuid4(),
    }
    emails = {k: f"proj-{k}+{org_a.hex[:5]}@example.com" for k in actors}
    mems = {k: uuid.uuid4() for k in actors}
    target_emp_id = uuid.uuid4()
    beta_emp_id = uuid.uuid4()
    team_id = uuid.uuid4()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                for oid, slug in [(org_a, f"pa-{org_a.hex[:5]}"), (org_b, f"pb-{org_b.hex[:5]}")]:
                    await conn.execute(
                        "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                        "created_at, updated_at) VALUES (%s, %s, 'Proj Org', 'active', 'UTC', "
                        "now(), now())",
                        (oid, slug),
                    )
                va = await seed_default_role_templates(conn, org_a)
                vb = await seed_default_role_templates(conn, org_b)

                for k, uid in actors.items():
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, false, '', now(), now())",
                        (uid, emails[k], f"Proj {k}", pw_hash),
                    )

                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_team "
                    "(id, org_id, department_id, name, created_at, updated_at) "
                    "VALUES (%s, %s, NULL, 'Product Eng', now(), now())",
                    (team_id, org_a),
                )
                role_slugs = {
                    "target": ("employee", True, False),
                    "lead": ("team_lead", True, False),
                    "hr": ("hr_manager", False, False),
                    "finance": ("finance_manager", False, False),
                    "admin": ("system_admin", False, True),
                    "coworker": ("employee", False, False),
                }
                for k, (rslug, on_team, is_adm) in role_slugs.items():
                    if k == "beta_hr":
                        continue
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', %s, 1, now(), now())",
                        (mems[k], org_a, actors[k], is_adm),
                    )
                    await conn.execute(
                        "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                        "role_version_id, effective_from, created_at) "
                        "VALUES (%s, %s, %s, %s, %s, now())",
                        (uuid.uuid4(), org_a, mems[k], va[rslug], today),
                    )
                    if on_team:
                        await conn.execute(
                            "INSERT INTO tenancy_team_assignment (id, org_id, membership_id, "
                            "team_id, is_primary, effective_from, created_at, updated_at) VALUES "
                            "(%s, %s, %s, %s, true, %s, now(), now())",
                            (uuid.uuid4(), org_a, mems[k], team_id, today),
                        )

                await conn.execute(
                    "INSERT INTO people_employee (id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, department_id, "
                    "primary_team_id, work_model, employment_type, status, hire_date, "
                    "location, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'EMP-T01', 'Target Employee', 'Targ', %s, 'Staff Engineer', "
                    "NULL, %s, 'remote', 'full_time', 'active', %s, 'NYC', 1, now(), now())",
                    (target_emp_id, org_a, mems["target"], emails["target"], team_id, today),
                )
                await conn.execute(
                    "INSERT INTO people_employee_contact (id, org_id, employee_id, personal_email, "
                    "phone, alternate_phone, residential_address, city, country, "
                    "emergency_contact_name, emergency_contact_phone, emergency_contact_relation, "
                    "social_linkedin, social_x, dob, gender, version, updated_at) VALUES "
                    "(%s, %s, %s, 'secret-personal@example.com', '+1-555-9999', '', "
                    "'99 Private Ln', '', '', '', '', '', '', '', "
                    "'1993-04-12', 'prefer_not_to_say', 1, now())",
                    (uuid.uuid4(), org_a, target_emp_id),
                )
                await conn.execute(
                    "INSERT INTO people_employee_sensitive_profile (id, org_id, employee_id, "
                    "national_id_last4, tax_identifier_masked, bank_name, bank_account_last4, "
                    "payroll_currency, base_salary_amount, pay_frequency, compliance_notes, "
                    "version, updated_at) VALUES "
                    "(%s, %s, %s, '7788', '***-**-7788', 'First Synth Bank', '4321', 'USD', "
                    "145000.000000, 'monthly', 'HR confidential check ok', 1, now())",
                    (uuid.uuid4(), org_a, target_emp_id),
                )

                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (mems["beta_hr"], org_b, actors["beta_hr"]),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, now())",
                    (uuid.uuid4(), org_b, mems["beta_hr"], vb["hr_manager"], today),
                )
                await conn.execute(
                    "INSERT INTO people_employee (id, org_id, membership_id, employee_number, "
                    "full_name, preferred_name, work_email, job_title, work_model, "
                    "employment_type, status, hire_date, location, version, "
                    "created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'EMP-B99', 'Beta Employee', '', %s, 'Manager', "
                    "'onsite', 'full_time', 'active', %s, 'LA', 1, now(), now())",
                    (beta_emp_id, org_b, mems["beta_hr"], emails["beta_hr"], today),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # Coworker receives indistinguishable 404 on another employee's detail
            await _login(client, emails["coworker"], pw)
            assert (
                await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            ).status_code == 404

            # Target self view: sees own contact & checklist, NOT payroll_identity (bank/tax/salary)
            await _login(client, emails["target"], pw)
            self_r = await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            assert self_r.status_code == 200
            self_d = self_r.json()
            assert self_d["projection_tier"] == "self"
            assert self_d["contact"]["personal_email"] == "secret-personal@example.com"
            assert self_d["payroll_identity"] is None
            assert self_d["hr_compliance"]["compliance_notes"] is None
            # Cross-tenant target from Beta -> 404
            assert (
                await client.get(f"/api/v1/orgs/{org_a}/employees/{beta_emp_id}")
            ).status_code == 404

            # Team Lead: team_safe only (no contact, payroll, or admin fields)
            await _login(client, emails["lead"], pw)
            lead_r = await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            assert lead_r.status_code == 200
            lead_d = lead_r.json()
            assert lead_d["projection_tier"] == "team_safe"
            assert lead_d["contact"] is None
            assert lead_d["payroll_identity"] is None
            assert lead_d["hr_compliance"] is None
            assert lead_d["admin_identity"] is None

            # HR Manager: sees contact + hr compliance notes, NO bank/tax payroll_identity
            await _login(client, emails["hr"], pw)
            hr_r = await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            assert hr_r.status_code == 200
            hr_d = hr_r.json()
            assert hr_d["projection_tier"] == "hr"
            assert hr_d["contact"]["phone"] == "+1-555-9999"
            assert hr_d["hr_compliance"]["compliance_notes"] == "HR confidential check ok"
            assert hr_d["payroll_identity"] is None

            # Finance Manager: sees payroll_identity, NO personal contact/DOB/compliance_notes/admin
            await _login(client, emails["finance"], pw)
            fin_r = await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            assert fin_r.status_code == 200
            fin_d = fin_r.json()
            assert fin_d["projection_tier"] == "finance"
            assert fin_d["payroll_identity"]["bank_account_last4"] == "4321"
            assert fin_d["payroll_identity"]["base_salary_amount"] == "145000.00"
            assert fin_d["contact"] is None
            assert fin_d["hr_compliance"] is None
            assert fin_d["admin_identity"] is None

            # System Admin: sees admin_identity + role_slugs, NO contact/payroll/HR compliance
            await _login(client, emails["admin"], pw)
            adm_r = await client.get(f"/api/v1/orgs/{org_a}/employees/{target_emp_id}")
            assert adm_r.status_code == 200
            adm_d = adm_r.json()
            assert adm_d["projection_tier"] == "admin_identity"
            assert adm_d["admin_identity"]["role_slugs"] == ["employee"]
            assert adm_d["contact"] is None
            assert adm_d["payroll_identity"] is None
            assert adm_d["hr_compliance"] is None
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], list(actors.values()))
        await close_loop_pools()
