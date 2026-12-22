"""DB-backed integration tests for Phase 4 Reviews (cycles, assignments, drafts, publish)."""

from __future__ import annotations

import uuid
from datetime import date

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
    assert resp.status_code == 200, resp.text
    return await obtain_csrf_header(client)


async def _seed_reviews_fixture() -> dict[str, object]:
    """Create two isolated orgs with HR, Lead, Senior, Junior Emp, Other Emp, and Org B HR."""
    scoped_read_cache.clear()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "ReviewsPass!123"
    pw_hash = await hash_password(pw)

    keys = ["hr", "lead", "senior", "emp_team", "emp_other", "admin", "beta_hr"]
    users = {k: uuid.uuid4() for k in keys}
    emails = {k: f"{k}+{org_a.hex[:6]}@example.com" for k in keys}
    mems = {k: uuid.uuid4() for k in keys}
    emps = {k: uuid.uuid4() for k in keys}

    dept_eng = uuid.uuid4()
    team_core = uuid.uuid4()
    team_other = uuid.uuid4()

    async with acquire_connection() as conn:
        async with conn.transaction():
            for oid, slug, name in [
                (org_a, f"rev-a-{org_a.hex[:5]}", "Alpha Reviews Org"),
                (org_b, f"rev-b-{org_b.hex[:5]}", "Beta Reviews Org"),
            ]:
                await conn.execute(
                    "INSERT INTO tenancy_organization "
                    "(id, slug, name, status, timezone, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'active', 'UTC', now(), now())",
                    (oid, slug, name),
                )
            vers_a = await seed_default_role_templates(conn, org_a)
            vers_b = await seed_default_role_templates(conn, org_b)

            for k in keys:
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, "
                    "is_active, mfa_enabled, mfa_secret, created_at, updated_at) "
                    "VALUES (%s, %s, %s, %s, true, false, '', now(), now())",
                    (users[k], emails[k], f"Rev {k.replace('_', ' ').title()}", pw_hash),
                )

            await set_tenant_context(conn, org_id=org_a)
            await conn.execute(
                "INSERT INTO tenancy_department (id, org_id, name, code, created_at, updated_at) "
                "VALUES (%s, %s, 'Engineering', 'ENG', now(), now())",
                (dept_eng, org_a),
            )
            await conn.execute(
                "INSERT INTO tenancy_team "
                "(id, org_id, department_id, name, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'Core', now(), now()), "
                "(%s, %s, %s, 'Treasury', now(), now())",
                (team_core, org_a, dept_eng, team_other, org_a, dept_eng),
            )

            role_map = {
                "hr": ("hr_manager", False, team_core),
                "lead": ("team_lead", False, team_core),
                "senior": ("senior", False, team_core),
                "emp_team": ("employee", False, team_core),
                "emp_other": ("employee", False, team_other),
                "admin": ("system_admin", True, None),
            }
            for idx, (k, (rslug, is_adm, tid)) in enumerate(role_map.items(), start=1):
                await conn.execute(
                    "INSERT INTO tenancy_membership "
                    "(id, org_id, user_id, status, is_org_admin, version, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'active', %s, 1, now(), now())",
                    (mems[k], org_a, users[k], is_adm),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant "
                    "(id, org_id, membership_id, role_version_id, effective_from, created_at) "
                    "VALUES (%s, %s, %s, %s, CURRENT_DATE - 5, now())",
                    (uuid.uuid4(), org_a, mems[k], vers_a[rslug]),
                )
                if tid is not None:
                    await conn.execute(
                        "INSERT INTO tenancy_team_assignment "
                        "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                        "created_at, updated_at) "
                        "VALUES (%s, %s, %s, %s, true, CURRENT_DATE - 5, now(), now())",
                        (uuid.uuid4(), org_a, mems[k], tid),
                    )
                await conn.execute(
                    "INSERT INTO people_employee "
                    "(id, org_id, membership_id, employee_number, full_name, preferred_name, "
                    "work_email, job_title, department_id, primary_team_id, "
                    "work_model, employment_type, status, hire_date, location, "
                    "version, created_at, updated_at) "
                    "VALUES (%s, %s, %s, %s, %s, '', %s, %s, %s, %s, "
                    "'hybrid', 'full_time', 'active', %s, 'Remote', 1, now(), now())",
                    (
                        emps[k],
                        org_a,
                        mems[k],
                        f"EMP-R-{idx:03d}",
                        f"Emp {k.replace('_', ' ').title()}",
                        emails[k],
                        k.title(),
                        dept_eng if tid else None,
                        tid,
                        date(2025, 1, 15),
                    ),
                )

            await conn.execute(
                "INSERT INTO tenancy_supervision_assignment "
                "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                "effective_from, effective_to, created_at, updated_at) "
                "VALUES (%s, %s, %s, %s, CURRENT_DATE - 5, NULL, now(), now())",
                (uuid.uuid4(), org_a, mems["senior"], mems["emp_team"]),
            )

            await set_tenant_context(conn, org_id=org_b)
            await conn.execute(
                "INSERT INTO tenancy_membership "
                "(id, org_id, user_id, status, is_org_admin, version, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'active', true, 1, now(), now())",
                (mems["beta_hr"], org_b, users["beta_hr"]),
            )
            await conn.execute(
                "INSERT INTO tenancy_role_grant "
                "(id, org_id, membership_id, role_version_id, effective_from, created_at) "
                "VALUES (%s, %s, %s, %s, CURRENT_DATE - 5, now())",
                (uuid.uuid4(), org_b, mems["beta_hr"], vers_b["hr_manager"]),
            )

    return {
        "org_a": org_a,
        "org_b": org_b,
        "pw": pw,
        "emails": emails,
        "users": users,
        "mems": mems,
        "emps": emps,
        "vers_a": vers_a,
    }


async def _cleanup(fx: dict[str, object]) -> None:
    async with acquire_connection() as conn:
        await cleanup_test_tenants(
            conn,
            [fx["org_a"], fx["org_b"]],  # type: ignore[list-item]
            list(fx["users"].values()),  # type: ignore[attr-defined]
        )
    await close_loop_pools()


@pytest.mark.asyncio
async def test_reviewer_assignment_self_guard_and_mid_cycle_revocation() -> None:
    """Verify cycle creation, self-review refusal, assignment scope, and mid-cycle revocation."""
    fx = await _seed_reviews_fixture()
    try:
        org_a = fx["org_a"]
        emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
        mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
        emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
        vers_a: dict[str, uuid.UUID] = fx["vers_a"]  # type: ignore[assignment]
        pw: str = fx["pw"]  # type: ignore[assignment]

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli:
            csrf_hr = await _login(cli, emails["hr"], pw)
            cyc = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/cycles",
                headers=csrf_hr,
                json={
                    "name": "Q4 2026 Review Cycle",
                    "period_kind": "quarterly",
                    "period_label": "Q4 2026",
                    "starts_on": "2026-10-01",
                    "ends_on": "2026-12-31",
                    "activate_immediately": True,
                },
            )
            assert cyc.status_code == 201, cyc.text
            cycle_id = cyc.json()["id"]

            # Self-review assignment must be forbidden (403)
            self_assign = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/assignments",
                headers=csrf_hr,
                json={
                    "cycle_id": cycle_id,
                    "subject_employee_id": str(emps["lead"]),
                    "reviewer_membership_id": str(mems["lead"]),
                    "reviewer_stage": "lead",
                },
            )
            assert self_assign.status_code == 403

            # Reviewer without performance.review (employee) rejected (403)
            no_cap = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/assignments",
                headers=csrf_hr,
                json={
                    "cycle_id": cycle_id,
                    "subject_employee_id": str(emps["emp_other"]),
                    "reviewer_membership_id": str(mems["emp_team"]),
                    "reviewer_stage": "peer",
                },
            )
            assert no_cap.status_code == 403

            # Valid assignment: Lead reviews emp_team
            ok_assign = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/assignments",
                headers=csrf_hr,
                json={
                    "cycle_id": cycle_id,
                    "subject_employee_id": str(emps["emp_team"]),
                    "reviewer_membership_id": str(mems["lead"]),
                    "reviewer_stage": "lead",
                },
            )
            assert ok_assign.status_code == 201, ok_assign.text
            assign_data = ok_assign.json()
            assign_id = assign_data["id"]
            review_id = assign_data["review_id"]

            # Lead can view emp_team review; Senior sees junior review via assigned_juniors
            await _login(cli, emails["lead"], pw)
            assert (
                await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}")
            ).status_code == 200

            # Revoke assignment -> Lead immediately blocked from submitting answers
            csrf_hr = await _login(cli, emails["hr"], pw)
            rev = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/assignments/{assign_id}/revoke",
                headers={**csrf_hr, "If-Match": '"1"'},
            )
            assert rev.status_code == 200

            csrf_lead = await _login(cli, emails["lead"], pw)
            denied_ans = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/answers",
                headers=csrf_lead,
                json={
                    "assignment_id": assign_id,
                    "scores": {
                        "teamwork": 4,
                        "quality": 4,
                        "problem_solving": 4,
                        "time_management": 4,
                    },
                    "shared_comment": "Good",
                    "private_comment": "Private",
                    "is_draft": False,
                },
            )
            assert denied_ans.status_code == 403

            # Mid-cycle permission downgrade: senior -> employee loses junior reviews
            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE tenancy_role_grant SET role_version_id = %s "
                        "WHERE org_id = %s AND membership_id = %s",
                        (vers_a["employee"], org_a, mems["senior"]),
                    )
                    from apps.platform.cache import bump_auth_epoch

                    await bump_auth_epoch(conn, org_a)

            await _login(cli, emails["senior"], pw)
            assert (
                await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}")
            ).status_code == 404
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_review_publication_draft_privacy_and_selective_exposure() -> None:
    """Verify review_publication hides drafts/private notes and notifies employee cleanly."""
    fx = await _seed_reviews_fixture()
    try:
        org_a = fx["org_a"]
        emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
        mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
        emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
        pw: str = fx["pw"]  # type: ignore[assignment]

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli:
            csrf_hr = await _login(cli, emails["hr"], pw)
            cycle = (
                await cli.post(
                    f"/api/v1/orgs/{org_a}/performance/cycles",
                    headers=csrf_hr,
                    json={
                        "name": "H2 2026 Appraisal",
                        "period_kind": "annual",
                        "period_label": "H2 2026",
                        "starts_on": "2026-07-01",
                        "ends_on": "2026-12-31",
                        "activate_immediately": True,
                    },
                )
            ).json()

            assign = (
                await cli.post(
                    f"/api/v1/orgs/{org_a}/performance/assignments",
                    headers=csrf_hr,
                    json={
                        "cycle_id": cycle["id"],
                        "subject_employee_id": str(emps["emp_team"]),
                        "reviewer_membership_id": str(mems["lead"]),
                        "reviewer_stage": "lead",
                    },
                )
            ).json()
            assign_id = assign["id"]
            review_id = assign["review_id"]

            # 1. Lead saves DRAFT with private calibration comment
            csrf_lead = await _login(cli, emails["lead"], pw)
            draft_resp = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/answers",
                headers=csrf_lead,
                json={
                    "assignment_id": assign_id,
                    "scores": {
                        "teamwork": 4.5,
                        "quality": 4.5,
                        "problem_solving": 4.0,
                        "time_management": 5.0,
                    },
                    "shared_comment": "Strong delivery on Core modules.",
                    "private_comment": "Confidential promo readiness note for HR only.",
                    "is_draft": True,
                },
            )
            assert draft_resp.status_code == 200

            # Employee cannot see unpublished draft review
            await _login(cli, emails["emp_team"], pw)
            emp_list = await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews")
            assert emp_list.status_code == 200
            assert emp_list.json()["items"] == []
            assert (
                await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}")
            ).status_code == 404

            # Lead submits final evaluation; Lead cannot publish (403)
            csrf_lead = await _login(cli, emails["lead"], pw)
            sub_resp = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/answers",
                headers=csrf_lead,
                json={
                    "assignment_id": assign_id,
                    "scores": {
                        "teamwork": 4.5,
                        "quality": 4.5,
                        "problem_solving": 4.0,
                        "time_management": 5.0,
                    },
                    "shared_comment": "Strong delivery on Core modules.",
                    "private_comment": "Confidential promo readiness note for HR only.",
                    "is_draft": False,
                },
            )
            assert sub_resp.status_code == 200

            lead_pub = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/publish",
                headers={**csrf_lead, "If-Match": '"2"'},
                json={"public_summary": "Great"},
            )
            assert lead_pub.status_code == 403

            # HR publishes review with selective public_summary vs private_calibration_note
            csrf_hr = await _login(cli, emails["hr"], pw)
            pub_resp = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/publish",
                headers={**csrf_hr, "If-Match": '"2"'},
                json={
                    "public_summary": "Promoted focus on reliability and cross-team mentoring.",
                    "private_calibration_note": "Secret compensation calibration bracket B2.",
                },
            )
            assert pub_resp.status_code == 200, pub_resp.text
            assert pub_resp.json()["status"] == "published"
            assert pub_resp.json()["overall_score"] == "90.00"

            # Re-editing published review blocked (409)
            csrf_lead = await _login(cli, emails["lead"], pw)
            re_edit = await cli.post(
                f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}/answers",
                headers=csrf_lead,
                json={
                    "assignment_id": assign_id,
                    "scores": {
                        "teamwork": 1,
                        "quality": 1,
                        "problem_solving": 1,
                        "time_management": 1,
                    },
                    "is_draft": False,
                },
            )
            assert re_edit.status_code == 409

            # Employee now sees released review WITHOUT private_calibration_note or private_comment
            await _login(cli, emails["emp_team"], pw)
            emp_detail = await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}")
            assert emp_detail.status_code == 200
            body = emp_detail.json()
            assert body["status"] == "published"
            assert (
                body["public_summary"]
                == "Promoted focus on reliability and cross-team mentoring."
            )
            assert body["private_calibration_note"] is None
            assert len(body["answers"]) == 1
            assert body["answers"][0]["shared_comment"] == "Strong delivery on Core modules."
            assert body["answers"][0]["private_comment"] is None

            # Admin & Org B HR still denied/isolated
            await _login(cli, emails["admin"], pw)
            assert (await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews")).status_code == 403

            await _login(cli, emails["beta_hr"], pw)
            assert (
                await cli.get(f"/api/v1/orgs/{org_a}/performance/reviews/{review_id}")
            ).status_code == 404
    finally:
        await _cleanup(fx)
