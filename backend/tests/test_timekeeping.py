"""DB-backed integration tests for Phase 3 Timekeeping (shifts, punches, corrections, leave)."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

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


async def _seed_two_orgs_fixture() -> dict[str, object]:
    """Create two isolated synthetic orgs with HR, Admin, Lead, Senior, Team Emp, Other Emp."""
    scoped_read_cache.clear()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "TimePass!123"
    pw_hash = await hash_password(pw)
    today = datetime.now(UTC).date()

    keys = ["hr", "admin", "lead", "senior", "emp_team", "emp_other", "beta_hr"]
    users = {k: uuid.uuid4() for k in keys}
    emails = {k: f"{k}+{org_a.hex[:6]}@example.com" for k in keys}
    mems = {k: uuid.uuid4() for k in keys}
    emps = {k: uuid.uuid4() for k in keys}

    dept_eng = uuid.uuid4()
    dept_fin = uuid.uuid4()
    team_core = uuid.uuid4()
    team_other = uuid.uuid4()
    dept_b = uuid.uuid4()
    team_b = uuid.uuid4()

    async with acquire_connection() as conn:
        async with conn.transaction():
            for oid, slug, name in [
                (org_a, f"time-a-{org_a.hex[:5]}", "Alpha Time Corp"),
                (org_b, f"time-b-{org_b.hex[:5]}", "Beta Time Corp"),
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
                    (users[k], emails[k], f"User {k.replace('_', ' ').title()}", pw_hash),
                )

            await set_tenant_context(conn, org_id=org_a)
            await conn.execute(
                "INSERT INTO tenancy_department (id, org_id, name, code, created_at, updated_at) "
                "VALUES (%s, %s, 'Engineering', 'ENG', now(), now()), "
                "(%s, %s, 'Finance', 'FIN', now(), now())",
                (dept_eng, org_a, dept_fin, org_a),
            )
            await conn.execute(
                "INSERT INTO tenancy_team "
                "(id, org_id, department_id, name, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'Core Team', now(), now()), "
                "(%s, %s, %s, 'Other Team', now(), now())",
                (team_core, org_a, dept_eng, team_other, org_a, dept_fin),
            )

            roles_a = {
                "hr": ("hr_manager", dept_eng, team_core, False),
                "admin": ("system_admin", dept_eng, team_core, True),
                "lead": ("team_lead", dept_eng, team_core, False),
                "senior": ("senior", dept_eng, team_core, False),
                "emp_team": ("employee", dept_eng, team_core, False),
                "emp_other": ("employee", dept_fin, team_other, False),
            }
            for idx, (k, (role_slug, did, tid, is_adm)) in enumerate(roles_a.items(), start=1):
                await conn.execute(
                    "INSERT INTO tenancy_membership "
                    "(id, org_id, user_id, status, is_org_admin, version, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'active', %s, 1, now(), now())",
                    (mems[k], org_a, users[k], is_adm),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant "
                    "(id, org_id, membership_id, role_version_id, effective_from, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, now())",
                    (uuid.uuid4(), org_a, mems[k], vers_a[role_slug], today - timedelta(days=30)),
                )
                await conn.execute(
                    "INSERT INTO tenancy_team_assignment "
                    "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                    "created_at, updated_at) VALUES (%s, %s, %s, %s, true, %s, now(), now())",
                    (uuid.uuid4(), org_a, mems[k], tid, today - timedelta(days=30)),
                )
                await conn.execute(
                    "INSERT INTO people_employee "
                    "(id, org_id, membership_id, employee_number, full_name, preferred_name, "
                    "work_email, job_title, department_id, primary_team_id, work_model, "
                    "employment_type, status, hire_date, location, version, "
                    "created_at, updated_at) "
                    "VALUES (%s, %s, %s, %s, %s, '', %s, %s, %s, %s, 'hybrid', 'full_time', "
                    "'active', %s, 'Remote', 1, now(), now())",
                    (
                        emps[k],
                        org_a,
                        mems[k],
                        f"EMP-{idx:03d}",
                        f"Alpha {k.replace('_', ' ').title()}",
                        emails[k],
                        role_slug.replace("_", " ").title(),
                        did,
                        tid,
                        today - timedelta(days=90),
                    ),
                )

            await conn.execute(
                "INSERT INTO tenancy_supervision_assignment "
                "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                "effective_from, effective_to, created_at, updated_at) "
                "VALUES (%s, %s, %s, %s, %s, NULL, now(), now())",
                (uuid.uuid4(), org_a, mems["senior"], mems["emp_team"], today - timedelta(days=10)),
            )

            # Seed org B cleanly
            await set_tenant_context(conn, org_id=org_b)
            await conn.execute(
                "INSERT INTO tenancy_department (id, org_id, name, code, created_at, updated_at) "
                "VALUES (%s, %s, 'Beta Eng', 'BENG', now(), now())",
                (dept_b, org_b),
            )
            await conn.execute(
                "INSERT INTO tenancy_team "
                "(id, org_id, department_id, name, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'Beta Team', now(), now())",
                (team_b, org_b, dept_b),
            )
            await conn.execute(
                "INSERT INTO tenancy_membership "
                "(id, org_id, user_id, status, is_org_admin, version, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'active', true, 1, now(), now())",
                (mems["beta_hr"], org_b, users["beta_hr"]),
            )
            await conn.execute(
                "INSERT INTO tenancy_role_grant "
                "(id, org_id, membership_id, role_version_id, effective_from, created_at) "
                "VALUES (%s, %s, %s, %s, %s, now())",
                (uuid.uuid4(), org_b, mems["beta_hr"], vers_b["hr_manager"], today),
            )
            await conn.execute(
                "INSERT INTO people_employee "
                "(id, org_id, membership_id, employee_number, full_name, preferred_name, "
                "work_email, job_title, department_id, primary_team_id, work_model, "
                "employment_type, status, hire_date, location, version, created_at, updated_at) "
                "VALUES (%s, %s, %s, 'B-001', 'Beta HR', '', %s, 'HR Lead', %s, %s, "
                "'remote', 'full_time', 'active', %s, 'Remote', 1, now(), now())",
                (emps["beta_hr"], org_b, mems["beta_hr"], emails["beta_hr"], dept_b, team_b, today),
            )

    return {
        "org_a": org_a,
        "org_b": org_b,
        "password": pw,
        "users": users,
        "emails": emails,
        "mems": mems,
        "emps": emps,
        "team_core": team_core,
        "team_other": team_other,
    }


async def _cleanup(fx: dict[str, object]) -> None:
    users: dict[str, uuid.UUID] = fx["users"]  # type: ignore[assignment]
    async with acquire_connection() as conn:
        await cleanup_test_tenants(
            conn,
            [fx["org_a"], fx["org_b"]],  # type: ignore[list-item]
            list(users.values()),
        )
    await close_loop_pools()


@pytest.mark.asyncio
async def test_shift_calendar_versioning_tz_and_overlap() -> None:
    """Verify shift versioning, IANA TZ validation, assignment overlap guard, and holidays."""
    fx = await _seed_two_orgs_fixture()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    org_b: uuid.UUID = fx["org_b"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://127.0.0.1:8000"
        ) as hr_client:
            csrf = await _login(hr_client, emails["hr"], pw)

            # Invalid IANA timezone rejected
            bad_tz = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/shifts",
                headers=csrf,
                json={
                    "code": "bad_tz",
                    "name": "Bad TZ",
                    "timezone": "Mars/Olympus_Mons",
                    "start_time": "09:00:00",
                    "end_time": "17:00:00",
                },
            )
            assert bad_tz.status_code == 422

            # Create v1 overnight shift in Asia/Karachi
            v1 = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/shifts",
                headers=csrf,
                json={
                    "code": "night_ops",
                    "name": "Night Ops",
                    "timezone": "Asia/Karachi",
                    "start_time": "22:00:00",
                    "end_time": "06:00:00",
                    "crosses_midnight": True,
                    "punch_pattern": "four_punch",
                    "grace_minutes": 15,
                    "break_minutes": 30,
                },
            )
            assert v1.status_code == 201, v1.text
            assert v1.json()["version_number"] == 1
            v1_id = v1.json()["id"]

            # Create v2 of the same shift code without mutating v1
            v2 = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/shifts",
                headers=csrf,
                json={
                    "code": "night_ops",
                    "name": "Night Ops Updated",
                    "timezone": "America/New_York",
                    "start_time": "21:00:00",
                    "end_time": "05:00:00",
                    "crosses_midnight": True,
                    "punch_pattern": "two_punch",
                },
            )
            assert v2.status_code == 201, v2.text
            assert v2.json()["version_number"] == 2
            v2_id = v2.json()["id"]

            # Assign finite interval + verify overlapping assignment rejected cleanly (409)
            a1 = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/shifts/assign",
                headers=csrf,
                json={
                    "employee_id": str(emps["emp_team"]),
                    "shift_version_id": v1_id,
                    "effective_from": "2026-01-01",
                    "effective_to": "2026-01-31",
                },
            )
            assert a1.status_code == 201, a1.text

            overlap = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/shifts/assign",
                headers=csrf,
                json={
                    "employee_id": str(emps["emp_team"]),
                    "shift_version_id": v2_id,
                    "effective_from": "2026-01-15",
                    "effective_to": "2026-02-15",
                },
            )
            assert overlap.status_code == 409

            # Add holiday
            hol = await hr_client.post(
                f"/api/v1/orgs/{org_a}/time/holidays",
                headers=csrf,
                json={
                    "holiday_date": "2026-03-23",
                    "name": "Foundation Day",
                    "holiday_kind": "company",
                },
            )
            assert hol.status_code == 201, hol.text
            hol_list = await hr_client.get(f"/api/v1/orgs/{org_a}/time/holidays")
            assert hol_list.status_code == 200
            assert any(h["name"] == "Foundation Day" for h in hol_list.json()["items"])

            # Cross-org tenant isolation -> 404
            cross = await hr_client.get(f"/api/v1/orgs/{org_b}/time/shifts")
            assert cross.status_code == 404
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_punch_ledger_tz_dst_overnight_and_idempotency() -> None:
    """Verify DST elapsed hours, overnight work_date mapping, idempotency, and role scopes."""
    fx = await _seed_two_orgs_fixture()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_client,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_client,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as senior_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as lead_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as admin_c,
        ):
            hr_csrf = await _login(hr_client, emails["hr"], pw)
            emp_csrf = await _login(emp_client, emails["emp_team"], pw)
            other_c = httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000")
            try:
                other_csrf = await _login(other_c, emails["emp_other"], pw)
                await _login(senior_c, emails["senior"], pw)
                await _login(lead_c, emails["lead"], pw)
                await _login(admin_c, emails["admin"], pw)

                # Create America/New_York shift + overnight Karachi shift
                ny_shift = await hr_client.post(
                    f"/api/v1/orgs/{org_a}/time/shifts",
                    headers=hr_csrf,
                    json={
                        "code": "ny_day",
                        "name": "NY Day",
                        "timezone": "America/New_York",
                        "start_time": "08:00:00",
                        "end_time": "16:00:00",
                        "crosses_midnight": False,
                        "punch_pattern": "four_punch",
                    },
                )
                assert ny_shift.status_code == 201
                ny_id = ny_shift.json()["id"]

                # DST fall-back day in NY: 2025-11-02 (02:00 repeated -> 9h real elapsed)
                # 08:00 EDT = 12:00Z, 16:00 EST = 21:00Z => 9 hours (540m) minus 30m break = 510m
                idem = f"punch-{uuid.uuid4().hex[:8]}"
                p_in = await emp_client.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**emp_csrf, "Idempotency-Key": idem},
                    json={
                        "shift_id": ny_id,
                        "kind": "check_in",
                        "recorded_at": "2025-11-02T12:00:00Z",
                    },
                )
                assert p_in.status_code == 201, p_in.text
                assert p_in.json()["work_date"] == "2025-11-02"

                # Duplicate Idempotency-Key replays cleanly without creating duplicate punch row
                p_in_replay = await emp_client.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**emp_csrf, "Idempotency-Key": idem},
                    json={
                        "shift_id": ny_id,
                        "kind": "check_in",
                        "recorded_at": "2025-11-02T12:00:00Z",
                    },
                )
                assert p_in_replay.status_code == 201
                assert p_in_replay.json()["id"] == p_in.json()["id"]
                async with acquire_connection() as conn:
                    async with conn.transaction():
                        await set_tenant_context(conn, org_id=org_a)
                        async with conn.cursor() as cur:
                            await cur.execute(
                                "SELECT COUNT(*) FROM time_punch_event "
                                "WHERE org_id = %s AND employee_id = %s",
                                (org_a, emps["emp_team"]),
                            )
                            assert int((await cur.fetchone())[0]) == 1  # type: ignore[index]

                # Payload mismatch on same key -> 409
                p_mismatch = await emp_client.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**emp_csrf, "Idempotency-Key": idem},
                    json={
                        "shift_id": ny_id,
                        "kind": "check_out",
                        "recorded_at": "2025-11-02T21:00:00Z",
                    },
                )
                assert p_mismatch.status_code == 409

                # Break + check-out on DST fall-back day
                for kind, ts in [
                    ("break_start", "2025-11-02T16:00:00Z"),
                    ("break_end", "2025-11-02T16:30:00Z"),
                    ("check_out", "2025-11-02T21:00:00Z"),
                ]:
                    res = await emp_client.post(
                        f"/api/v1/orgs/{org_a}/attendance/punches",
                        headers={**emp_csrf, "Idempotency-Key": f"{idem}-{kind}"},
                        json={"shift_id": ny_id, "kind": kind, "recorded_at": ts},
                    )
                    assert res.status_code == 201, res.text
                    if kind == "check_out":
                        # 9h UTC span minus 30m break = 510 minutes exact
                        assert res.json()["worked_minutes"] == 510

                # Overnight shift: check-in 23:00 Asia/Karachi (18:00Z), out 04:00 next day (23:00Z)
                night = await hr_client.post(
                    f"/api/v1/orgs/{org_a}/time/shifts",
                    headers=hr_csrf,
                    json={
                        "code": "khi_night",
                        "name": "Karachi Night",
                        "timezone": "Asia/Karachi",
                        "start_time": "22:00:00",
                        "end_time": "06:00:00",
                        "crosses_midnight": True,
                        "punch_pattern": "two_punch",
                    },
                )
                assert night.status_code == 201
                night_id = night.json()["id"]

                n_in = await emp_client.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**emp_csrf, "Idempotency-Key": f"{idem}-n-in"},
                    json={
                        "shift_id": night_id,
                        "kind": "check_in",
                        "recorded_at": "2025-11-10T18:00:00Z",  # 23:00 PKT on Nov 10
                    },
                )
                assert n_in.status_code == 201
                assert n_in.json()["work_date"] == "2025-11-10"

                n_out = await emp_client.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**emp_csrf, "Idempotency-Key": f"{idem}-n-out"},
                    json={
                        "shift_id": night_id,
                        "kind": "check_out",
                        # 04:00 PKT on Nov 11 -> still belongs to Nov 10 overnight work_date!
                        "recorded_at": "2025-11-10T23:00:00Z",
                    },
                )
                assert n_out.status_code == 201
                assert n_out.json()["work_date"] == "2025-11-10"
                assert n_out.json()["worked_minutes"] == 300

                # Punch for emp_other in Other Team
                o_in = await other_c.post(
                    f"/api/v1/orgs/{org_a}/attendance/punches",
                    headers={**other_csrf, "Idempotency-Key": f"{idem}-o-in"},
                    json={
                        "shift_id": ny_id,
                        "kind": "check_in",
                        "recorded_at": "2025-11-11T13:00:00Z",
                    },
                )
                assert o_in.status_code == 201

                # Verify projections and counts per role
                senior_days = await senior_c.get(f"/api/v1/orgs/{org_a}/attendance/days")
                assert senior_days.status_code == 200
                senior_emp_ids = {d["employee_id"] for d in senior_days.json()["items"]}
                assert str(emps["emp_team"]) in senior_emp_ids
                assert str(emps["emp_other"]) not in senior_emp_ids

                lead_days = await lead_c.get(f"/api/v1/orgs/{org_a}/attendance/days")
                assert lead_days.status_code == 200
                assert str(emps["emp_other"]) not in {
                    d["employee_id"] for d in lead_days.json()["items"]
                }
                assert lead_days.json()["counts"]["total"] == len(lead_days.json()["items"])

                hr_days = await hr_client.get(f"/api/v1/orgs/{org_a}/attendance/days")
                assert hr_days.status_code == 200
                assert str(emps["emp_other"]) in {
                    d["employee_id"] for d in hr_days.json()["items"]
                }

                # System Admin must NOT access attendance business records
                adm_days = await admin_c.get(f"/api/v1/orgs/{org_a}/attendance/days")
                assert adm_days.status_code == 403
            finally:
                await other_c.aclose()
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_correction_workflow_team_hr_self_approval_and_changed_scope() -> None:
    """Verify two-stage correction approval, Senior redaction, self ban, and team change."""
    fx = await _seed_two_orgs_fixture()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
    team_other: uuid.UUID = fx["team_other"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as senior_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as lead_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
        ):
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            await _login(senior_c, emails["senior"], pw)
            lead_csrf = await _login(lead_c, emails["lead"], pw)
            hr_csrf = await _login(hr_c, emails["hr"], pw)

            # Submit correction by emp_team
            sub = await emp_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections",
                headers=emp_csrf,
                json={
                    "work_date": "2026-02-02",
                    "requested_check_in_at": "2026-02-02T09:00:00Z",
                    "requested_check_out_at": "2026-02-02T17:30:00Z",
                    "reason": "Medical clinic appointment before work",
                },
            )
            assert sub.status_code == 201, sub.text
            corr_id = sub.json()["id"]

            # Senior sees redacted reason (no attendance.review capability)
            sen_list = await senior_c.get(f"/api/v1/orgs/{org_a}/attendance/corrections")
            assert sen_list.status_code == 200
            item = next(c for c in sen_list.json()["items"] if c["id"] == corr_id)
            assert item["reason"] == "[Reason omitted for scope]"
            assert item["can_review"] is False

            # Self-approval attempt banned cleanly (403)
            self_dec = await emp_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections/{corr_id}/decisions",
                headers={**emp_csrf, "If-Match": '"1"'},
                json={"decision": "approve", "note": "self"},
            )
            assert self_dec.status_code == 403

            # Stale If-Match rejected (412)
            stale_dec = await lead_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections/{corr_id}/decisions",
                headers={**lead_csrf, "If-Match": '"99"'},
                json={"stage": "lead", "decision": "approve", "note": "lead ok"},
            )
            assert stale_dec.status_code == 412

            # Lead approves lead stage -> pending_hr
            lead_dec = await lead_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections/{corr_id}/decisions",
                headers={**lead_csrf, "If-Match": '"1"'},
                json={"stage": "lead", "decision": "approve", "note": "Verified by lead"},
            )
            assert lead_dec.status_code == 200
            assert lead_dec.json()["status"] == "pending_hr"

            # HR completes final HR stage -> approved & projects worked_minutes
            hr_dec = await hr_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections/{corr_id}/decisions",
                headers={**hr_csrf, "If-Match": '"2"'},
                json={"stage": "hr", "decision": "approve", "note": "Final HR approval"},
            )
            assert hr_dec.status_code == 200
            assert hr_dec.json()["status"] == "approved"

            # Second correction: move emp_team to team_other before decision -> old lead denied!
            sub2 = await emp_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections",
                headers=emp_csrf,
                json={"work_date": "2026-02-03", "reason": "Transit delay"},
            )
            assert sub2.status_code == 201
            corr2_id = sub2.json()["id"]

            mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE people_employee SET primary_team_id = %s "
                        "WHERE org_id = %s AND id = %s",
                        (team_other, org_a, emps["emp_team"]),
                    )
                    await conn.execute(
                        "UPDATE tenancy_team_assignment SET team_id = %s "
                        "WHERE org_id = %s AND membership_id = %s",
                        (team_other, org_a, mems["emp_team"]),
                    )

            denied_lead = await lead_c.post(
                f"/api/v1/orgs/{org_a}/attendance/corrections/{corr2_id}/decisions",
                headers={**lead_csrf, "If-Match": '"1"'},
                json={"stage": "lead", "decision": "approve"},
            )
            assert denied_lead.status_code == 403
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_leave_reservation_accrual_concurrency_and_counts() -> None:
    """Verify idempotent accruals, concurrent leave serialization, and matching counts."""
    fx = await _seed_two_orgs_fixture()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c1,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c2,
        ):
            hr_csrf = await _login(hr_c, emails["hr"], pw)
            csrf1 = await _login(emp_c1, emails["emp_team"], pw)
            csrf2 = await _login(emp_c2, emails["emp_team"], pw)

            # Accrue 4 annual days twice with same source_id -> second is idempotent no-op
            acc_payload = {
                "employee_id": str(emps["emp_team"]),
                "leave_type": "annual",
                "days": 4,
                "source_id": "q1-2026-grant",
            }
            a1 = await hr_c.post(
                f"/api/v1/orgs/{org_a}/leave/accruals", headers=hr_csrf, json=acc_payload
            )
            assert a1.status_code == 201 and a1.json()["applied"] is True
            a2 = await hr_c.post(
                f"/api/v1/orgs/{org_a}/leave/accruals", headers=hr_csrf, json=acc_payload
            )
            assert a2.status_code == 200 and a2.json()["applied"] is False

            # Concurrent requests for 3 weekdays (4 days available -> 1 wins, 1 loses!)
            r1_coro = emp_c1.post(
                f"/api/v1/orgs/{org_a}/leave/requests",
                headers={**csrf1, "Idempotency-Key": f"lv-1-{uuid.uuid4().hex[:8]}"},
                json={
                    "leave_type": "annual",
                    "start_date": "2026-04-06",  # Mon-Wed (3 weekdays)
                    "end_date": "2026-04-08",
                    "reason": "Spring break trip A",
                },
            )
            r2_coro = emp_c2.post(
                f"/api/v1/orgs/{org_a}/leave/requests",
                headers={**csrf2, "Idempotency-Key": f"lv-2-{uuid.uuid4().hex[:8]}"},
                json={
                    "leave_type": "annual",
                    "start_date": "2026-04-13",  # Mon-Wed next week (3 weekdays)
                    "end_date": "2026-04-15",
                    "reason": "Spring break trip B",
                },
            )
            res1, res2 = await asyncio.gather(r1_coro, r2_coro)
            statuses = sorted([res1.status_code, res2.status_code])
            assert statuses == [201, 409], (
                f"Expected [201, 409], got {statuses}: {res1.text} / {res2.text}"
            )

            # Check balances reflect exact 3.00 reserved, 1.00 available
            bal = await emp_c1.get(f"/api/v1/orgs/{org_a}/leave/balances")
            assert bal.status_code == 200
            annual = next(b for b in bal.json()["balances"] if b["leave_type"] == "annual")
            assert Decimal(annual["accrued_days"]) == Decimal("4.00")
            assert Decimal(annual["reserved_days"]) == Decimal("3.00")
            assert Decimal(annual["available_days"]) == Decimal("1.00")

            # Check counts match filtered list items (Acceptance Case #2)
            l_all = await hr_c.get(f"/api/v1/orgs/{org_a}/leave/requests")
            assert l_all.status_code == 200
            assert l_all.json()["counts"]["pending"] == len(l_all.json()["items"])
            assert l_all.json()["counts"]["total"] == len(l_all.json()["items"])
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_leave_review_decisions_self_approval_cancellation_and_redaction() -> None:
    """Verify leave approval, attendance sync, Senior redaction, cancellation, and roles."""
    fx = await _seed_two_orgs_fixture()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    emps: dict[str, uuid.UUID] = fx["emps"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as lead_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as senior_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as admin_c,
        ):
            hr_csrf = await _login(hr_c, emails["hr"], pw)
            lead_csrf = await _login(lead_c, emails["lead"], pw)
            await _login(senior_c, emails["senior"], pw)
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            await _login(admin_c, emails["admin"], pw)

            await hr_c.post(
                f"/api/v1/orgs/{org_a}/leave/accruals",
                headers=hr_csrf,
                json={
                    "employee_id": str(emps["emp_team"]),
                    "leave_type": "annual",
                    "days": 10,
                    "source_id": f"init-{date.today().isoformat()}",
                },
            )
            created = await emp_c.post(
                f"/api/v1/orgs/{org_a}/leave/requests",
                headers={**emp_csrf, "Idempotency-Key": f"lv-rev-{uuid.uuid4().hex[:8]}"},
                json={
                    "leave_type": "annual",
                    "start_date": "2026-05-04",
                    "end_date": "2026-05-05",  # Mon-Tue (2 weekdays)
                    "reason": "Private family health checkup",
                },
            )
            assert created.status_code == 201
            req_id = created.json()["id"]

            # Self-approval attempt banned cleanly (403)
            self_ok = await emp_c.post(
                f"/api/v1/orgs/{org_a}/leave/requests/{req_id}/decisions",
                headers={**emp_csrf, "If-Match": '"1"'},
                json={"decision": "approve"},
            )
            assert self_ok.status_code == 403

            # Senior sees supervised junior's leave request with redacted reason & can_review=False
            sen_list = await senior_c.get(f"/api/v1/orgs/{org_a}/leave/requests")
            assert sen_list.status_code == 200
            item = next(r for r in sen_list.json()["items"] if r["id"] == req_id)
            assert item["reason"] == "[Reason omitted for scope]"
            assert item["can_review"] is False

            # Lead approves leave -> releases reservation & deducts 2 days, projects leave days
            dec = await lead_c.post(
                f"/api/v1/orgs/{org_a}/leave/requests/{req_id}/decisions",
                headers={**lead_csrf, "If-Match": '"1"'},
                json={"decision": "approve", "note": "Enjoy your time off"},
            )
            assert dec.status_code == 200
            assert dec.json()["status"] == "approved"

            bal_used = await emp_c.get(f"/api/v1/orgs/{org_a}/leave/balances")
            ann = next(b for b in bal_used.json()["balances"] if b["leave_type"] == "annual")
            assert Decimal(ann["reserved_days"]) == Decimal("0.00")
            assert Decimal(ann["used_days"]) == Decimal("2.00")
            assert Decimal(ann["available_days"]) == Decimal("8.00")

            # Verify attendance day projected with status 'leave'
            att = await emp_c.get(
                f"/api/v1/orgs/{org_a}/attendance/days?from=2026-05-04&to=2026-05-05"
            )
            assert att.status_code == 200
            assert len(att.json()["items"]) == 2
            assert all(d["status"] == "leave" for d in att.json()["items"])

            # Cancel approved leave -> ledger adds reversal restoring balance to 10.00
            cancel = await emp_c.post(
                f"/api/v1/orgs/{org_a}/workflows/{req_id}/decisions",
                headers={**emp_csrf, "If-Match": '"2"'},
                json={"decision": "cancel", "note": "Plans changed"},
            )
            assert cancel.status_code == 200
            assert cancel.json()["status"] == "cancelled"

            bal_restored = await emp_c.get(f"/api/v1/orgs/{org_a}/leave/balances")
            ann2 = next(b for b in bal_restored.json()["balances"] if b["leave_type"] == "annual")
            assert Decimal(ann2["available_days"]) == Decimal("10.00")

            # System Admin denied leave business endpoints (403)
            adm_leave = await admin_c.get(f"/api/v1/orgs/{org_a}/leave/requests")
            assert adm_leave.status_code == 403
    finally:
        await _cleanup(fx)
