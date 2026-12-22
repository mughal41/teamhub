"""DB-backed tests for Phase 2 onboarding drafts, submission, spreadsheet dry-run, and replay."""

from __future__ import annotations

import uuid

import httpx
import pytest

from apps.identity.security import hash_password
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
async def test_onboarding_draft_and_submit_idempotency() -> None:
    """Verify onboarding draft sanitization, If-Match concurrency, submit, and replay safety."""
    org_id = uuid.uuid4()
    hr_uid, emp_uid = uuid.uuid4(), uuid.uuid4()
    hr_m, emp_m = uuid.uuid4(), uuid.uuid4()
    dept_id = uuid.uuid4()
    pw = "OnboardPass!12"
    pw_hash = await hash_password(pw)
    hr_email = f"onbhr+{org_id.hex[:5]}@example.com"
    emp_email = f"onbemp+{org_id.hex[:5]}@example.com"

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Onboard Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"onb-{org_id.hex[:5]}"),
                )
                vers = await seed_default_role_templates(conn, org_id)
                for uid, em, nm in [(hr_uid, hr_email, "HR"), (emp_uid, emp_email, "Emp")]:
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, %s, %s, true, false, '', now(), now())",
                        (uid, em, nm, pw_hash),
                    )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Engineering', 'ENG', now(), now())",
                    (dept_id, org_id),
                )
                for mid, uid, rslug in [(hr_m, hr_uid, "hr_manager"), (emp_m, emp_uid, "employee")]:
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', false, 1, now(), now())",
                        (mid, org_id, uid),
                    )
                    await conn.execute(
                        "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                        "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                        "CURRENT_DATE, now())",
                        (uuid.uuid4(), org_id, mid, vers[rslug]),
                    )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            emp_csrf = await _login(client, emp_email, pw)
            assert (
                await client.post(
                    f"/api/v1/orgs/{org_id}/onboarding/drafts",
                    headers=emp_csrf,
                    json={"mode": "quick_add", "payload": {"full_name": "Denied"}},
                )
            ).status_code == 403

            hr_csrf = await _login(client, hr_email, pw)
            d1 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/drafts",
                headers=hr_csrf,
                json={
                    "mode": "full_setup",
                    "current_step": 1,
                    "payload": {
                        "full_name": "Ada Newhire",
                        "work_email": f"ada.newhire+{org_id.hex[:4]}@example.com",
                        "employee_number": "EMP-NEW1",
                        "ssn": "999-00-1111",
                        "department_id": str(dept_id),
                    },
                },
            )
            assert d1.status_code == 201
            draft = d1.json()
            assert "ssn" not in draft["payload"]
            draft_id = draft["id"]

            # Patch draft with If-Match + check stale conflict
            p1 = await client.patch(
                f"/api/v1/orgs/{org_id}/onboarding/drafts/{draft_id}",
                headers={**hr_csrf, "If-Match": str(draft["version"])},
                json={
                    "current_step": 3,
                    "payload": {
                        "job_title": "Senior QA",
                        "hire_date": "2026-06-01",
                        "base_salary_amount": "98000.00",
                    },
                },
            )
            assert p1.status_code == 200
            assert p1.json()["version"] == 2
            assert (
                await client.patch(
                    f"/api/v1/orgs/{org_id}/onboarding/drafts/{draft_id}",
                    headers={**hr_csrf, "If-Match": "1"},
                    json={"current_step": 4},
                )
            ).status_code == 412

            # Submit idempotently
            sub_hdrs = {**hr_csrf, "Idempotency-Key": f"sub-{draft_id[:16]}"}
            s1 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/drafts/{draft_id}/submit",
                headers=sub_hdrs,
                json={"send_invite": True},
            )
            assert s1.status_code == 201
            s2 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/drafts/{draft_id}/submit",
                headers=sub_hdrs,
                json={"send_invite": True},
            )
            assert s2.status_code == 201
            assert s2.json()["employee_id"] == s1.json()["employee_id"]

            # Different draft with duplicate email returns 409
            d2 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/drafts",
                headers=hr_csrf,
                json={
                    "mode": "quick_add",
                    "payload": {
                        "full_name": "Dup Person",
                        "work_email": f"ada.newhire+{org_id.hex[:4]}@example.com",
                        "employee_number": "EMP-NEW2",
                        "hire_date": "2026-06-02",
                    },
                },
            )
            dup_sub = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/drafts/{d2.json()['id']}/submit",
                headers={**hr_csrf, "Idempotency-Key": f"dup-{draft_id[:16]}"},
                json={"send_invite": False},
            )
            assert dup_sub.status_code == 409
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [hr_uid, emp_uid])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_import_preview_diagnostics_and_resumable_replay() -> None:
    """Verify dry-run formula/duplicate diagnostics and safe per-row resumable commit replay."""
    org_id = uuid.uuid4()
    hr_uid = uuid.uuid4()
    hr_m = uuid.uuid4()
    dept_id = uuid.uuid4()
    pw = "ImportPass!12"
    pw_hash = await hash_password(pw)
    hr_email = f"imphr+{org_id.hex[:5]}@example.com"

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Import Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"imp-{org_id.hex[:5]}"),
                )
                vers = await seed_default_role_templates(conn, org_id)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, "
                    "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Import HR', %s, true, false, '', now(), now())",
                    (hr_uid, hr_email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Operations', 'OPS', now(), now())",
                    (dept_id, org_id),
                )
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                    "is_org_admin, version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (hr_m, org_id, hr_uid),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                    "CURRENT_DATE, now())",
                    (uuid.uuid4(), org_id, hr_m, vers["hr_manager"]),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            hr_csrf = await _login(client, hr_email, pw)

            preview = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/imports",
                headers=hr_csrf,
                json={
                    "file_name": "new_hires.csv",
                    "rows": [
                        {
                            "row_key": "r-valid-1",
                            "employee_number": "IMP-001",
                            "full_name": "Clean Hire One",
                            "work_email": f"clean1+{org_id.hex[:4]}@example.com",
                            "job_title": "Coordinator",
                            "department_name": "Operations",
                            "work_model": "hybrid",
                            "hire_date": "2026-07-01",
                        },
                        {
                            "row_key": "r-valid-2",
                            "employee_number": "IMP-002",
                            "full_name": "Clean Hire Two",
                            "work_email": f"clean2+{org_id.hex[:4]}@example.com",
                            "job_title": "Specialist",
                            "department_name": "Operations",
                            "work_model": "remote",
                            "hire_date": "2026-07-01",
                        },
                        {
                            "row_key": "r-formula-bad",
                            "employee_number": "IMP-003",
                            "full_name": "=CMD|' /C calc'!A0",
                            "work_email": f"formula+{org_id.hex[:4]}@example.com",
                            "job_title": "Analyst",
                            "department_name": "UnknownDept",
                            "hire_date": "not-a-date",
                        },
                    ],
                },
            )
            assert preview.status_code == 201
            pbody = preview.json()
            assert pbody["valid_rows"] == 2
            assert pbody["invalid_rows"] == 1
            bad_codes = {d["code"] for d in pbody["rows"][2]["diagnostics"]}
            assert "formula_injection_blocked" in bad_codes
            assert "unknown_department" in bad_codes
            assert "invalid_date" in bad_codes
            batch_id = pbody["batch_id"]

            # Partial commit for r-valid-1 only -> 1 newly committed
            c1 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/imports/{batch_id}/commit",
                headers={**hr_csrf, "Idempotency-Key": f"commit-1-{batch_id[:8]}"},
                json={"row_keys": ["r-valid-1"], "skip_invalid": True},
            )
            assert c1.status_code == 200
            assert c1.json()["newly_committed"] == 1
            emp1_id = c1.json()["rows"][0]["created_employee_id"]

            # Resume full commit with a DIFFERENT Idempotency-Key: skips r-valid-1 cleanly,
            # commits r-valid-2, skips invalid r-formula-bad without failing!
            c2 = await client.post(
                f"/api/v1/orgs/{org_id}/onboarding/imports/{batch_id}/commit",
                headers={**hr_csrf, "Idempotency-Key": f"commit-2-{batch_id[:8]}"},
                json={"skip_invalid": True},
            )
            assert c2.status_code == 200
            c2b = c2.json()
            assert c2b["already_committed"] == 1
            assert c2b["newly_committed"] == 1
            assert c2b["skipped_invalid"] == 1
            assert c2b["total_committed"] == 2
            assert c2b["rows"][0]["created_employee_id"] == emp1_id

            # Verify directory count equals exactly 2 created employees
            dir_r = await client.get(f"/api/v1/orgs/{org_id}/employees")
            assert dir_r.json()["counts"]["total"] == 2
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [hr_uid])
        await close_loop_pools()
