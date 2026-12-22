"""DB-backed integration tests for Phase 3 Collaboration (tasks, calendar, inbox, notifications)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from apps.collaboration.email_adapter import (
    get_memory_sent_emails,
    reset_memory_email_state,
    set_memory_email_failure,
)
from apps.identity.security import hash_password
from apps.platform.cache import scoped_read_cache
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.management.commands.run_worker import run_worker_iteration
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


async def _seed_collab_orgs() -> dict[str, object]:
    """Create two isolated orgs with HR, Admin, Lead, Senior, Team Emp, and Other Emp."""
    scoped_read_cache.clear()
    reset_memory_email_state()
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    pw = "CollabPass!123"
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
                (org_a, f"col-a-{org_a.hex[:5]}", "Alpha Collab"),
                (org_b, f"col-b-{org_b.hex[:5]}", "Beta Collab"),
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
                    (users[k], emails[k], f"Collab {k.replace('_', ' ').title()}", pw_hash),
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
                        f"EMP-C{idx:03d}",
                        f"Collab {k.replace('_', ' ').title()}",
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

    return {
        "org_a": org_a,
        "org_b": org_b,
        "password": pw,
        "users": users,
        "emails": emails,
        "mems": mems,
        "team_core": team_core,
        "team_other": team_other,
    }


async def _cleanup(fx: dict[str, object]) -> None:
    reset_memory_email_state()
    users: dict[str, uuid.UUID] = fx["users"]  # type: ignore[assignment]
    async with acquire_connection() as conn:
        await cleanup_test_tenants(
            conn,
            [fx["org_a"], fx["org_b"]],  # type: ignore[list-item]
            list(users.values()),
        )
    await close_loop_pools()


@pytest.mark.asyncio
async def test_task_scope_and_optimistic_concurrency() -> None:
    """Verify scoped task creation, assignee visibility, If-Match version guard, and admin ban."""
    fx = await _seed_collab_orgs()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    org_b: uuid.UUID = fx["org_b"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as lead_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as other_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as admin_c,
        ):
            lead_csrf = await _login(lead_c, emails["lead"], pw)
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            other_csrf = await _login(other_c, emails["emp_other"], pw)
            await _login(admin_c, emails["admin"], pw)

            created = await lead_c.post(
                f"/api/v1/orgs/{org_a}/tasks",
                headers=lead_csrf,
                json={
                    "assignee_membership_id": str(mems["emp_team"]),
                    "title": "Submit Q2 Security Review",
                    "priority": "high",
                    "due_date": "2026-06-15",
                },
            )
            assert created.status_code == 201, created.text
            task_id = created.json()["id"]

            # Assignee sees task; unrelated emp_other does NOT
            emp_tasks = await emp_c.get(f"/api/v1/orgs/{org_a}/tasks")
            assert emp_tasks.status_code == 200
            assert any(t["id"] == task_id for t in emp_tasks.json()["items"])

            other_tasks = await other_c.get(f"/api/v1/orgs/{org_a}/tasks")
            assert other_tasks.status_code == 200
            assert all(t["id"] != task_id for t in other_tasks.json()["items"])

            other_patch = await other_c.patch(
                f"/api/v1/orgs/{org_a}/tasks/{task_id}",
                headers={**other_csrf, "If-Match": '"1"'},
                json={"status": "completed"},
            )
            assert other_patch.status_code == 404

            # Stale If-Match rejected -> valid If-Match succeeds
            stale = await emp_c.patch(
                f"/api/v1/orgs/{org_a}/tasks/{task_id}",
                headers={**emp_csrf, "If-Match": '"5"'},
                json={"status": "completed"},
            )
            assert stale.status_code == 412

            ok = await emp_c.patch(
                f"/api/v1/orgs/{org_a}/tasks/{task_id}",
                headers={**emp_csrf, "If-Match": '"1"'},
                json={"status": "completed"},
            )
            assert ok.status_code == 200
            assert ok.json()["version"] == 2

            # System Admin denied business task endpoint, cross-org denied 404
            assert (await admin_c.get(f"/api/v1/orgs/{org_a}/tasks")).status_code == 403
            assert (await emp_c.get(f"/api/v1/orgs/{org_b}/tasks")).status_code == 404
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_calendar_scope_visibility_and_rsvp() -> None:
    """Verify event visibility (org vs participant-only) and participant-only RSVP updates."""
    fx = await _seed_collab_orgs()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as other_c,
        ):
            hr_csrf = await _login(hr_c, emails["hr"], pw)
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            other_csrf = await _login(other_c, emails["emp_other"], pw)

            # Non-HR cannot publish org-wide event (403)
            denied_org_ev = await emp_c.post(
                f"/api/v1/orgs/{org_a}/calendar/events",
                headers=emp_csrf,
                json={
                    "title": "Unauthorized All-Hands",
                    "visibility": "org",
                    "starts_at": "2026-07-01T14:00:00Z",
                    "ends_at": "2026-07-01T15:00:00Z",
                },
            )
            assert denied_org_ev.status_code == 403

            # Participant-scoped event: HR invites emp_team only
            priv_ev = await hr_c.post(
                f"/api/v1/orgs/{org_a}/calendar/events",
                headers=hr_csrf,
                json={
                    "title": "1:1 Career Sync",
                    "visibility": "participants",
                    "starts_at": "2026-07-02T14:00:00Z",
                    "ends_at": "2026-07-02T14:30:00Z",
                    "participant_membership_ids": [str(mems["emp_team"])],
                },
            )
            assert priv_ev.status_code == 201
            ev_id = priv_ev.json()["id"]

            # emp_team sees & RSVPs; emp_other does not see and gets 404 on RSVP
            emp_evs = await emp_c.get(f"/api/v1/orgs/{org_a}/calendar/events")
            assert any(e["id"] == ev_id for e in emp_evs.json()["items"])
            rsvp = await emp_c.post(
                f"/api/v1/orgs/{org_a}/calendar/events/{ev_id}/rsvp",
                headers=emp_csrf,
                json={"rsvp_status": "accepted"},
            )
            assert rsvp.status_code == 200
            assert rsvp.json()["rsvp_status"] == "accepted"

            other_evs = await other_c.get(f"/api/v1/orgs/{org_a}/calendar/events")
            assert all(e["id"] != ev_id for e in other_evs.json()["items"])
            other_rsvp = await other_c.post(
                f"/api/v1/orgs/{org_a}/calendar/events/{ev_id}/rsvp",
                headers=other_csrf,
                json={"rsvp_status": "accepted"},
            )
            assert other_rsvp.status_code == 404
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_inbox_receipts_isolation_and_replies() -> None:
    """Verify recipient-scoped threads and isolated per-actor read_at receipts."""
    fx = await _seed_collab_orgs()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as lead_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as other_c,
        ):
            hr_csrf = await _login(hr_c, emails["hr"], pw)
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            lead_csrf = await _login(lead_c, emails["lead"], pw)
            await _login(other_c, emails["emp_other"], pw)

            started = await hr_c.post(
                f"/api/v1/orgs/{org_a}/inbox/threads",
                headers=hr_csrf,
                json={
                    "subject": "Shift Swap Coverage",
                    "body": "Please confirm coverage for Friday.",
                    "recipient_membership_ids": [str(mems["emp_team"]), str(mems["lead"])],
                },
            )
            assert started.status_code == 201
            tid = started.json()["id"]

            # Non-recipient emp_other cannot list or read thread
            other_list = await other_c.get(f"/api/v1/orgs/{org_a}/inbox/threads")
            assert all(t["id"] != tid for t in other_list.json()["items"])
            other_get = await other_c.get(f"/api/v1/orgs/{org_a}/inbox/threads/{tid}")
            assert other_get.status_code == 404

            # Sender is read immediately; both recipients start unread=True
            emp_list_1 = await emp_c.get(f"/api/v1/orgs/{org_a}/inbox/threads")
            assert next(t for t in emp_list_1.json()["items"] if t["id"] == tid)["unread"] is True

            # emp_team marks read -> emp_team unread=False, lead STILL unread=True!
            mark = await emp_c.post(
                f"/api/v1/orgs/{org_a}/inbox/threads/{tid}/read",
                headers=emp_csrf,
            )
            assert mark.status_code == 200
            assert mark.json()["unread"] is False
            assert mark.json()["read_at"] is not None

            lead_list = await lead_c.get(f"/api/v1/orgs/{org_a}/inbox/threads")
            assert next(t for t in lead_list.json()["items"] if t["id"] == tid)["unread"] is True

            # Lead replies -> emp_team becomes unread=True again cleanly
            rep = await lead_c.post(
                f"/api/v1/orgs/{org_a}/inbox/threads/{tid}",
                headers=lead_csrf,
                json={"body": "Confirmed from my end."},
            )
            assert rep.status_code == 201
            assert len(rep.json()["messages"]) == 2
            emp_list_2 = await emp_c.get(f"/api/v1/orgs/{org_a}/inbox/threads")
            assert next(t for t in emp_list_2.json()["items"] if t["id"] == tid)["unread"] is True
    finally:
        await _cleanup(fx)


@pytest.mark.asyncio
async def test_notification_delivery_preferences_retry_and_dashboard_scope() -> None:
    """Verify notification preferences, minimal-metadata email retry/dead-letter, and dashboard."""
    fx = await _seed_collab_orgs()
    org_a: uuid.UUID = fx["org_a"]  # type: ignore[assignment]
    emails: dict[str, str] = fx["emails"]  # type: ignore[assignment]
    mems: dict[str, uuid.UUID] = fx["mems"]  # type: ignore[assignment]
    pw: str = fx["password"]  # type: ignore[assignment]

    try:
        transport = httpx.ASGITransport(app=application)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as hr_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as emp_c,
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as admin_c,
        ):
            hr_csrf = await _login(hr_c, emails["hr"], pw)
            emp_csrf = await _login(emp_c, emails["emp_team"], pw)
            await _login(admin_c, emails["admin"], pw)

            # Fetch and update notification preferences with If-Match
            pref_get = await emp_c.get(f"/api/v1/orgs/{org_a}/notification-preferences")
            assert pref_get.status_code == 200
            ver = pref_get.json()["version"]
            pref_patch = await emp_c.patch(
                f"/api/v1/orgs/{org_a}/notification-preferences",
                headers={**emp_csrf, "If-Match": f'"{ver}"'},
                json={"email_messages": True, "frequency": "immediate"},
            )
            assert pref_patch.status_code == 200
            assert pref_patch.json()["version"] == ver + 1

            # Create inbox thread so notification + pending email delivery attempt are enqueued
            secret_text = "SENSITIVE_BODY_DO_NOT_EMAIL"
            await hr_c.post(
                f"/api/v1/orgs/{org_a}/inbox/threads",
                headers=hr_csrf,
                json={
                    "subject": "Private Note",
                    "body": secret_text,
                    "recipient_membership_ids": [str(mems["emp_team"])],
                },
            )

            # Notification list strictly excludes secret message body (minimal metadata only)
            notifs = await emp_c.get(f"/api/v1/orgs/{org_a}/notifications")
            assert notifs.status_code == 200
            assert notifs.json()["unread_count"] >= 1
            for item in notifs.json()["items"]:
                assert secret_text not in item["summary"]

            # Simulate transient failure -> verify backoff increment -> then clear failure -> sent!
            set_memory_email_failure(emails["emp_team"], True)
            await run_worker_iteration("test-worker-1")

            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    async with conn.cursor() as cur:
                        await cur.execute(
                            "SELECT status, attempt_count, next_retry_at "
                            "FROM collab_delivery_attempt "
                            "WHERE org_id = %s AND recipient_email = %s "
                            "ORDER BY created_at DESC LIMIT 1",
                            (org_a, emails["emp_team"]),
                        )
                        att_row = await cur.fetchone()
                        assert att_row is not None
                        assert att_row[0] == "pending"
                        assert att_row[1] == 1
                        assert att_row[2] is not None
                        # Force retry due immediately for attempts 2 & 3 -> test dead_letter cap
                        await conn.execute(
                            "UPDATE collab_delivery_attempt "
                            "SET next_retry_at = now() - interval '1 second' "
                            "WHERE org_id = %s AND recipient_email = %s",
                            (org_a, emails["emp_team"]),
                        )

            await run_worker_iteration("test-worker-2")
            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE collab_delivery_attempt "
                        "SET next_retry_at = now() - interval '1 second' "
                        "WHERE org_id = %s AND recipient_email = %s",
                        (org_a, emails["emp_team"]),
                    )
            await run_worker_iteration("test-worker-3")

            async with acquire_connection() as conn:
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    async with conn.cursor() as cur:
                        await cur.execute(
                            "SELECT status, attempt_count FROM collab_delivery_attempt "
                            "WHERE org_id = %s AND recipient_email = %s "
                            "ORDER BY created_at DESC LIMIT 1",
                            (org_a, emails["emp_team"]),
                        )
                        dlq = await cur.fetchone()
                        assert dlq is not None and dlq[0] == "dead_letter" and dlq[1] == 3

            # Verify healthy delivery works cleanly on subsequent notification without leaks
            set_memory_email_failure(emails["emp_team"], False)
            await hr_c.post(
                f"/api/v1/orgs/{org_a}/inbox/threads",
                headers=hr_csrf,
                json={
                    "subject": "Followup Ping",
                    "body": "SECRET_2",
                    "recipient_membership_ids": [str(mems["emp_team"])],
                },
            )
            await run_worker_iteration("test-worker-4")
            sent = get_memory_sent_emails()
            assert any(m["to"] == emails["emp_team"] and "SECRET_2" not in m["body"] for m in sent)

            # Verify System Admin dashboard excludes business summaries; Employee sees scoped counts
            adm_dash = await admin_c.get(f"/api/v1/orgs/{org_a}/dashboard")
            assert adm_dash.status_code == 200
            assert adm_dash.json()["attendance_summary"] is None
            assert adm_dash.json()["leave_summary"] is None
            assert adm_dash.json()["open_tasks"] == []

            emp_dash = await emp_c.get(f"/api/v1/orgs/{org_a}/dashboard")
            assert emp_dash.status_code == 200
            assert emp_dash.json()["unread_threads"] >= 1
    finally:
        await _cleanup(fx)
