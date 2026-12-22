"""DB-backed integration tests for Phase 4 Hiring (openings, scope, interviews, conversion)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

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


async def _seed_hiring_fixture() -> dict[str, object]:
    """Create two isolated synthetic orgs with HR, Lead, Employee, Admin, and Org B HR."""
    scoped_read_cache.clear()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "HiringPass!123"
    pw_hash = await hash_password(pw)

    keys = ["hr", "lead", "lead2", "emp", "admin", "beta_hr"]
    users = {k: uuid.uuid4() for k in keys}
    emails = {k: f"{k}+{org_a.hex[:6]}@example.com" for k in keys}
    mems = {k: uuid.uuid4() for k in keys}
    dept_eng = uuid.uuid4()
    team_core = uuid.uuid4()

    async with acquire_connection() as conn:
        async with conn.transaction():
            for oid, slug, name in [
                (org_a, f"hire-a-{org_a.hex[:5]}", "Alpha Hiring Org"),
                (org_b, f"hire-b-{org_b.hex[:5]}", "Beta Hiring Org"),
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
                    (users[k], emails[k], f"Hire {k.title()}", pw_hash),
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
                "VALUES (%s, %s, %s, 'Core Platform', now(), now())",
                (team_core, org_a, dept_eng),
            )

            role_map = {
                "hr": ("hr_manager", False),
                "lead": ("team_lead", False),
                "lead2": ("team_lead", False),
                "emp": ("employee", False),
                "admin": ("system_admin", True),
            }
            for k, (rslug, is_adm) in role_map.items():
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
        "dept_eng": dept_eng,
        "team_core": team_core,
        "pw": pw,
        "emails": emails,
        "users": users,
        "mems": mems,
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
async def test_job_opening_lifecycle_and_tenant_isolation() -> None:
    """Verify job_opening create, lifecycle transitions, stale If-Match, and RLS isolation."""
    fx = await _seed_hiring_fixture()
    try:
        org_a = fx["org_a"]
        org_b = fx["org_b"]
        emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
        pw: str = fx["pw"]  # type: ignore[assignment]

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli:
            csrf = await _login(cli, emails["emp"], pw)
            denied = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs",
                headers=csrf,
                json={"code": "REQ-NO", "title": "Denied"},
            )
            assert denied.status_code == 403

            csrf = await _login(cli, emails["hr"], pw)
            created = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs",
                headers=csrf,
                json={
                    "code": "req-eng-1",
                    "title": "Senior Backend Engineer",
                    "department_id": str(fx["dept_eng"]),
                    "team_id": str(fx["team_core"]),
                    "work_model": "hybrid",
                    "employment_type": "full_time",
                    "headcount": 2,
                    "salary_min": "120000",
                    "salary_max": "150000",
                    "currency": "USD",
                },
            )
            assert created.status_code == 201, created.text
            job = created.json()
            assert job["status"] == "draft"
            assert job["code"] == "REQ-ENG-1"
            job_id = job["id"]

            # Stale If-Match rejected
            stale = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}/transitions",
                headers={**csrf, "If-Match": '"99"'},
                json={"action": "open"},
            )
            assert stale.status_code == 412

            # Open -> pause -> close -> closed edit blocked -> reopen
            opened = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}/transitions",
                headers={**csrf, "If-Match": '"1"'},
                json={"action": "open"},
            )
            assert opened.status_code == 200
            assert opened.json()["status"] == "open"

            closed = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}/transitions",
                headers={**csrf, "If-Match": '"2"'},
                json={"action": "close", "reason": "Filled"},
            )
            assert closed.status_code == 200
            assert closed.json()["status"] == "closed"

            edit_closed = await cli.patch(
                f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}",
                headers={**csrf, "If-Match": '"3"'},
                json={"headcount": 5},
            )
            assert edit_closed.status_code == 409

            reopened = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}/transitions",
                headers={**csrf, "If-Match": '"3"'},
                json={"action": "reopen"},
            )
            assert reopened.status_code == 200
            assert reopened.json()["status"] == "open"

        # Org B cannot see Org A opening
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli_b:
            await _login(cli_b, emails["beta_hr"], pw)
            cross = await cli_b.get(f"/api/v1/orgs/{org_a}/recruitment/jobs/{job_id}")
            assert cross.status_code == 404
            own_list = await cli_b.get(f"/api/v1/orgs/{org_b}/recruitment/jobs")
            assert own_list.status_code == 200
            assert own_list.json()["items"] == []
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_candidate_scope_stage_history_and_interview_schedule() -> None:
    """Verify candidate_scope redaction, stage_history, and interview_schedule isolation."""
    fx = await _seed_hiring_fixture()
    try:
        org_a = fx["org_a"]
        emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
        mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
        pw: str = fx["pw"]  # type: ignore[assignment]

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli:
            csrf = await _login(cli, emails["hr"], pw)
            j_resp = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/jobs",
                headers=csrf,
                json={
                    "code": "REQ-CORE-2",
                    "title": "Platform Designer",
                    "open_immediately": True,
                },
            )
            job_id = j_resp.json()["id"]

            a1 = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications",
                headers=csrf,
                json={
                    "job_opening_id": job_id,
                    "full_name": "Candidate One",
                    "email": "cand.one@example.com",
                    "phone": "+15550101",
                    "notes": "Private HR comp expectation 140k",
                },
            )
            assert a1.status_code == 201, a1.text
            app1_id = a1.json()["id"]

            a2 = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications",
                headers=csrf,
                json={
                    "job_opening_id": job_id,
                    "full_name": "Candidate Two",
                    "email": "cand.two@example.com",
                    "phone": "+15550202",
                    "notes": "Secret note two",
                },
            )
            assert a2.status_code == 201
            app2_id = a2.json()["id"]

            # Move app1 to interview and schedule interview assigning ONLY lead (not lead2)
            mv = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app1_id}/stage",
                headers={**csrf, "If-Match": '"1"'},
                json={
                    "to_stage": "interview",
                    "offered_salary": "135000",
                    "reason": "Strong portfolio",
                },
            )
            assert mv.status_code == 200

            starts = datetime.now(UTC) + timedelta(days=2)
            ends = starts + timedelta(hours=1)

            # Reject cross-org participant from org_b
            bad_int = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/interviews",
                headers=csrf,
                json={
                    "application_id": app1_id,
                    "title": "Design Panel",
                    "starts_at": starts.isoformat(),
                    "ends_at": ends.isoformat(),
                    "participants": [
                        {"membership_id": str(mems["beta_hr"]), "role": "interviewer"}
                    ],
                },
            )
            assert bad_int.status_code == 422

            good_int = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/interviews",
                headers=csrf,
                json={
                    "application_id": app1_id,
                    "title": "Design Panel",
                    "interview_kind": "panel",
                    "starts_at": starts.isoformat(),
                    "ends_at": ends.isoformat(),
                    "location": "Room 4A",
                    "participants": [
                        {"membership_id": str(mems["lead"]), "role": "lead_interviewer"}
                    ],
                },
            )
            assert good_int.status_code == 201, good_int.text
            int_id = good_int.json()["id"]

            # Lead (assigned participant) sees ONLY app1 with redacted sensitive fields & no app2
            csrf_lead = await _login(cli, emails["lead"], pw)
            lead_apps = await cli.get(f"/api/v1/orgs/{org_a}/recruitment/applications")
            assert lead_apps.status_code == 200
            body = lead_apps.json()
            assert [it["id"] for it in body["items"]] == [app1_id]
            assert body["summary"]["total"] == 1
            assert body["items"][0]["redacted"] is True
            assert body["items"][0]["notes"] == ""
            assert body["items"][0]["phone"] == ""
            assert body["items"][0]["offered_salary"] is None

            # Lead denied unassigned app2 (404 indistinguishable)
            unassigned_res = await cli.get(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app2_id}"
            )
            assert unassigned_res.status_code == 404

            # Lead submits interview RSVP + feedback
            fb = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/interviews/{int_id}/feedback",
                headers=csrf_lead,
                json={
                    "response_status": "accepted",
                    "feedback": "Strong architecture",
                    "rating": 5,
                },
            )
            assert fb.status_code == 200

            # Unassigned lead2 cannot see interviews/applications (403)
            await _login(cli, emails["lead2"], pw)
            lead2_int = await cli.get(f"/api/v1/orgs/{org_a}/recruitment/interviews")
            assert lead2_int.status_code == 403
            lead2_app = await cli.get(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app1_id}"
            )
            assert lead2_app.status_code == 403

            # Admin also denied recruitment routes
            await _login(cli, emails["admin"], pw)
            adm_apps = await cli.get(f"/api/v1/orgs/{org_a}/recruitment/applications")
            assert adm_apps.status_code == 403
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_candidate_conversion_idempotency_and_identity_separation() -> None:
    """Verify candidate_conversion replay safety, conflict detection, and employee link."""
    fx = await _seed_hiring_fixture()
    try:
        org_a = fx["org_a"]
        emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
        pw: str = fx["pw"]  # type: ignore[assignment]

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as cli:
            csrf = await _login(cli, emails["hr"], pw)
            job = (
                await cli.post(
                    f"/api/v1/orgs/{org_a}/recruitment/jobs",
                    headers=csrf,
                    json={
                        "code": "REQ-CONV-1",
                        "title": "QA Engineer",
                        "department_id": str(fx["dept_eng"]),
                        "team_id": str(fx["team_core"]),
                        "open_immediately": True,
                    },
                )
            ).json()

            app = (
                await cli.post(
                    f"/api/v1/orgs/{org_a}/recruitment/applications",
                    headers=csrf,
                    json={
                        "job_opening_id": job["id"],
                        "full_name": "Convert Candidate",
                        "email": "converted.person@example.com",
                        "phone": "+15550909",
                        "location": "Remote",
                    },
                )
            ).json()
            app_id = app["id"]

            # Cannot convert before hired
            not_hired = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/convert-onboarding",
                headers={**csrf, "Idempotency-Key": "conv-early"},
                json={"mode": "quick_add"},
            )
            assert not_hired.status_code == 409

            # Move -> offer -> hired
            mv_offer = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/stage",
                headers={**csrf, "If-Match": '"1"'},
                json={"to_stage": "offer", "offered_salary": "98000", "offered_currency": "USD"},
            )
            assert mv_offer.status_code == 200
            mv_hired = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/stage",
                headers={**csrf, "If-Match": '"2"'},
                json={"to_stage": "hired", "reason": "Offer accepted"},
            )
            assert mv_hired.status_code == 200

            # Concurrent/replay conversion with Idempotency-Key -> single draft
            conv1 = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/convert-onboarding",
                headers={**csrf, "Idempotency-Key": "conv-key-1"},
                json={"mode": "quick_add"},
            )
            assert conv1.status_code == 201, conv1.text
            draft_id = conv1.json()["draft_id"]

            replay = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/convert-onboarding",
                headers={**csrf, "Idempotency-Key": "conv-key-1"},
                json={"mode": "quick_add"},
            )
            assert replay.status_code == 201
            assert replay.json()["draft_id"] == draft_id

            # Same key with different payload -> 409
            conflict = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/convert-onboarding",
                headers={**csrf, "Idempotency-Key": "conv-key-1"},
                json={"mode": "full_setup"},
            )
            assert conflict.status_code == 409

            # New key on already-converted application returns the existing single draft (no dup)
            second_key = await cli.post(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}/convert-onboarding",
                headers={**csrf, "Idempotency-Key": "conv-key-2"},
                json={"mode": "quick_add"},
            )
            assert second_key.status_code == 200
            assert second_key.json()["draft_id"] == draft_id
            assert second_key.json()["created"] is False

            # Candidate identity remains separate: zero employee rows until draft submitted
            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    async with conn.cursor() as cur:
                        await cur.execute(
                            "SELECT COUNT(*) FROM people_employee WHERE org_id = %s",
                            (org_a,),
                        )
                        assert int((await cur.fetchone())[0]) == 0  # type: ignore[index]

            # Submit onboarding draft -> links onboarded_employee_id back to application
            sub = await cli.post(
                f"/api/v1/orgs/{org_a}/onboarding/drafts/{draft_id}/submit",
                headers={**csrf, "Idempotency-Key": "sub-conv-1"},
                json={"send_invite": False},
            )
            assert sub.status_code == 201, sub.text
            emp_id = sub.json()["employee_id"]

            detail_resp = await cli.get(
                f"/api/v1/orgs/{org_a}/recruitment/applications/{app_id}"
            )
            detail = detail_resp.json()
            assert detail["onboarded_draft_id"] == draft_id
            assert detail["onboarded_employee_id"] == emp_id
    finally:
        await _cleanup(fx)
