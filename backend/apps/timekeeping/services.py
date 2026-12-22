"""Transactional services for shifts, timezone-aware punches, corrections, and leave."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from psycopg import AsyncConnection

from apps.people.services import DomainError
from apps.platform.audit import record_audit_event
from apps.platform.cache import bump_collab_epoch, bump_time_epoch
from apps.platform.idempotency import (
    complete_idempotency,
    compute_request_hash,
    reserve_idempotency,
)
from apps.platform.outbox import enqueue_outbox_event
from apps.tenancy.policies import ActorContext, authorize_action


def validate_timezone_name(tz_name: str) -> ZoneInfo:
    """Validate an IANA timezone name strictly."""
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError as exc:
        raise DomainError(
            status=422,
            code="invalid_timezone",
            message=f"Unknown IANA timezone '{tz_name}'.",
            field_errors={"timezone": ["Provide a valid IANA timezone such as America/New_York."]},
        ) from exc


def resolve_shift_work_date(
    *,
    recorded_at_utc: datetime,
    tz_name: str,
    shift_start: time,
    shift_end: time,
    crosses_midnight: bool,
    grace_minutes: int,
) -> date:
    """Map UTC punch instant to local shift calendar date (handling overnight + DST)."""
    tz = validate_timezone_name(tz_name)
    utc_dt = (
        recorded_at_utc.astimezone(UTC)
        if recorded_at_utc.tzinfo
        else recorded_at_utc.replace(tzinfo=UTC)
    )
    local_dt = utc_dt.astimezone(tz)
    local_date = local_dt.date()
    if crosses_midnight:
        # Punches in early morning belonging to yesterday's overnight shift map to local_date - 1.
        cutoff_min = shift_end.hour * 60 + shift_end.minute + grace_minutes + 240
        local_min = local_dt.hour * 60 + local_dt.minute
        start_min = shift_start.hour * 60 + shift_start.minute
        if local_min <= cutoff_min and local_min < start_min:
            return local_date - timedelta(days=1)
    return local_date


async def seed_default_shift_and_leave_policies(
    conn: AsyncConnection, *, org_id: uuid.UUID
) -> tuple[uuid.UUID, dict[str, uuid.UUID]]:
    """Ensure active default shift and leave policies exist for org_id."""
    shift_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_shift_version (
            id, org_id, code, name, version_number, timezone, start_time, end_time,
            crosses_midnight, punch_pattern, grace_minutes, break_minutes, status, created_at
        )
        VALUES (
            %s, %s, 'standard_day', 'Standard Day Shift', 1, 'UTC', '09:00:00', '17:00:00',
            false, 'two_punch', 15, 0, 'active', now()
        )
        ON CONFLICT (org_id, code, version_number) DO NOTHING
        """,
        (shift_id, org_id),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id FROM time_shift_version
            WHERE org_id = %s AND status = 'active'
            ORDER BY version_number DESC, created_at ASC
            LIMIT 1
            """,
            (org_id,),
        )
        srow = await cur.fetchone()
    assert srow is not None
    active_shift_id = srow[0]

    policy_ids: dict[str, uuid.UUID] = {}
    defaults = [
        ("annual", "Annual Leave", Decimal("20.00"), True, False),
        ("sick", "Sick Leave", Decimal("10.00"), True, False),
        ("personal", "Personal Leave", Decimal("5.00"), True, False),
    ]
    for ltype, name, days, half_ok, hr_final in defaults:
        pid = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO time_leave_policy_version (
                id, org_id, leave_type, name, version_number,
                annual_allowance_days, allow_half_day, requires_hr_final, status, created_at
            )
            VALUES (%s, %s, %s, %s, 1, %s, %s, %s, 'active', now())
            ON CONFLICT (org_id, leave_type, version_number) DO NOTHING
            """,
            (pid, org_id, ltype, name, days, half_ok, hr_final),
        )
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id FROM time_leave_policy_version
                WHERE org_id = %s AND leave_type = %s AND status = 'active'
                ORDER BY version_number DESC LIMIT 1
                """,
                (org_id, ltype),
            )
            prow = await cur.fetchone()
        assert prow is not None
        policy_ids[ltype] = prow[0]

    return active_shift_id, policy_ids


async def _load_actor_employee(
    conn: AsyncConnection, *, org_id: uuid.UUID, actor: ActorContext
) -> uuid.UUID:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT id FROM people_employee WHERE org_id = %s AND membership_id = %s",
            (org_id, actor.membership_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(
            status=404, code="not_found", message="No linked employee profile for actor."
        )
    return row[0]


async def _load_subject_scope(
    conn: AsyncConnection, *, org_id: uuid.UUID, employee_id: uuid.UUID
) -> tuple[uuid.UUID | None, frozenset[uuid.UUID], str]:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT membership_id, primary_team_id, full_name FROM people_employee "
            "WHERE org_id = %s AND id = %s",
            (org_id, employee_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Employee not found.")
    teams: set[uuid.UUID] = set()
    if row[1] is not None:
        teams.add(row[1])
    if row[0] is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT team_id FROM tenancy_team_assignment
                WHERE org_id = %s AND membership_id = %s
                  AND effective_from <= CURRENT_DATE
                  AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
                """,
                (org_id, row[0]),
            )
            for r in await cur.fetchall():
                teams.add(r[0])
    return row[0], frozenset(teams), str(row[2])


async def _enqueue_in_app_notification(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    recipient_membership_id: uuid.UUID,
    category: str,
    title: str,
    summary: str,
    action_href: str,
    logical_event_id: str,
) -> None:
    """Create a minimal-metadata notification and optional delivery attempt inside commit."""
    notif_id = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO collab_notification (
                id, org_id, recipient_membership_id, category, title, summary,
                action_href, read_at, logical_event_id, created_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, NULL, %s, now())
            ON CONFLICT (org_id, logical_event_id, recipient_membership_id) DO NOTHING
            RETURNING id
            """,
            (
                notif_id,
                org_id,
                recipient_membership_id,
                category,
                title[:200],
                summary[:280],
                action_href[:255],
                logical_event_id[:160],
            ),
        )
        inserted = await cur.fetchone()
    if inserted is None:
        return

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT u.email, COALESCE(np.frequency, 'immediate'),
                   COALESCE(np.email_leave, true), COALESCE(np.email_attendance, true),
                   COALESCE(np.email_messages, true)
            FROM tenancy_membership m
            JOIN identity_user u ON u.id = m.user_id
            LEFT JOIN collab_notification_preference np
              ON np.org_id = m.org_id AND np.membership_id = m.id
            WHERE m.org_id = %s AND m.id = %s AND m.status = 'active'
            """,
            (org_id, recipient_membership_id),
        )
        pref = await cur.fetchone()
    if pref is not None:
        email_addr, freq, em_leave, em_att, em_msg = pref
        wants_email = (
            (category == "leave" and em_leave)
            or (category == "attendance" and em_att)
            or (category == "messages" and em_msg)
            or (category in {"requests", "tasks", "system"})
        )
        if wants_email and freq == "immediate":
            await conn.execute(
                """
                INSERT INTO collab_delivery_attempt (
                    id, org_id, notification_id, channel, recipient_email,
                    status, attempt_count, last_error, created_at, updated_at
                )
                VALUES (%s, %s, %s, 'email', %s, 'pending', 0, '', now(), now())
                """,
                (uuid.uuid4(), org_id, inserted[0], email_addr),
            )
    await bump_collab_epoch(conn, org_id)


async def create_shift_version(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    code: str,
    name: str,
    timezone_name: str,
    start_time: time,
    end_time: time,
    crosses_midnight: bool,
    punch_pattern: str,
    grace_minutes: int,
    break_minutes: int,
    correlation_id: str,
) -> dict[str, Any]:
    """Create next versioned shift template with validated IANA zone."""
    if not (
        authorize_action(actor, "attendance.review")
        or authorize_action(actor, "admin.org_settings.manage")
    ):
        raise DomainError(
            status=403, code="forbidden", message="Missing capability to manage shifts."
        )
    validate_timezone_name(timezone_name)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT COALESCE(MAX(version_number), 0) FROM time_shift_version "
            "WHERE org_id = %s AND code = %s",
            (actor.org_id, code),
        )
        max_ver = int((await cur.fetchone())[0])  # type: ignore[index]
    next_ver = max_ver + 1
    shift_id = uuid.uuid4()
    await conn.execute(
        """
        UPDATE time_shift_version
        SET status = 'archived'
        WHERE org_id = %s AND code = %s AND status = 'active'
        """,
        (actor.org_id, code),
    )
    await conn.execute(
        """
        INSERT INTO time_shift_version (
            id, org_id, code, name, version_number, timezone, start_time, end_time,
            crosses_midnight, punch_pattern, grace_minutes, break_minutes, status, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', now())
        """,
        (
            shift_id,
            actor.org_id,
            code,
            name,
            next_ver,
            timezone_name,
            start_time,
            end_time,
            crosses_midnight,
            punch_pattern,
            grace_minutes,
            break_minutes,
        ),
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.review",
        action="shift.version_created",
        resource_type="shift_version",
        resource_id=str(shift_id),
        correlation_id=correlation_id,
        safe_changes={"code": code, "version": next_ver, "timezone": timezone_name},
    )
    return {
        "id": str(shift_id),
        "code": code,
        "name": name,
        "version_number": next_ver,
        "timezone": timezone_name,
        "start_time": start_time.isoformat(),
        "end_time": end_time.isoformat(),
        "crosses_midnight": crosses_midnight,
        "punch_pattern": punch_pattern,
        "grace_minutes": grace_minutes,
        "break_minutes": break_minutes,
    }


async def assign_employee_shift(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    employee_id: uuid.UUID,
    shift_version_id: uuid.UUID,
    effective_from: date,
    effective_to: date | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Assign an effective-dated shift version to an employee cleanly."""
    if not authorize_action(actor, "attendance.review"):
        raise DomainError(
            status=403, code="forbidden", message="Missing attendance.review capability."
        )
    if effective_to is not None and effective_to < effective_from:
        raise DomainError(
            status=422,
            code="validation_error",
            message="effective_to cannot precede effective_from.",
        )

    await _load_subject_scope(conn, org_id=actor.org_id, employee_id=employee_id)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT id FROM time_shift_version WHERE org_id = %s AND id = %s",
            (actor.org_id, shift_version_id),
        )
        if await cur.fetchone() is None:
            raise DomainError(status=404, code="not_found", message="Shift version not found.")

        await cur.execute(
            """
            SELECT id, effective_from, effective_to
            FROM time_shift_assignment
            WHERE org_id = %s AND employee_id = %s
            ORDER BY effective_from DESC FOR UPDATE
            """,
            (actor.org_id, employee_id),
        )
        existing = await cur.fetchall()

    for ex_id, ex_from, ex_to in existing:
        if ex_to is None and ex_from < effective_from:
            await conn.execute(
                "UPDATE time_shift_assignment SET effective_to = %s, updated_at = now() "
                "WHERE org_id = %s AND id = %s",
                (effective_from - timedelta(days=1), actor.org_id, ex_id),
            )
            continue
        ex_end = ex_to or date(9999, 12, 31)
        new_end = effective_to or date(9999, 12, 31)
        if ex_from <= new_end and effective_from <= ex_end:
            raise DomainError(
                status=409,
                code="shift_overlap",
                message="Shift assignment overlaps an existing interval.",
            )

    assign_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_shift_assignment (
            id, org_id, employee_id, shift_version_id, effective_from,
            effective_to, created_by_membership_id, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, now(), now())
        """,
        (
            assign_id,
            actor.org_id,
            employee_id,
            shift_version_id,
            effective_from,
            effective_to,
            actor.membership_id,
        ),
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.review",
        action="shift.assigned",
        resource_type="employee",
        resource_id=str(employee_id),
        correlation_id=correlation_id,
        safe_changes={
            "shift_version_id": str(shift_version_id),
            "effective_from": effective_from.isoformat(),
        },
    )
    return {
        "assignment_id": str(assign_id),
        "employee_id": str(employee_id),
        "shift_version_id": str(shift_version_id),
        "effective_from": effective_from.isoformat(),
    }


async def create_holiday(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    holiday_date: date,
    name: str,
    holiday_kind: str,
    location_code: str,
    is_paid: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Create a holiday calendar entry for org_id."""
    if not (
        authorize_action(actor, "attendance.review")
        or authorize_action(actor, "leave.review")
        or authorize_action(actor, "admin.org_settings.manage")
    ):
        raise DomainError(
            status=403, code="forbidden", message="Missing permission to manage holidays."
        )
    hid = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT 1 FROM time_holiday_calendar "
            "WHERE org_id = %s AND holiday_date = %s AND location_code = %s",
            (actor.org_id, holiday_date, location_code),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="holiday_conflict",
                message="A holiday already exists for this date and location.",
            )
    await conn.execute(
        """
        INSERT INTO time_holiday_calendar (
            id, org_id, holiday_date, name, holiday_kind, location_code, is_paid, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, now())
        """,
        (hid, actor.org_id, holiday_date, name, holiday_kind, location_code, is_paid),
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.review",
        action="holiday.created",
        resource_type="holiday",
        resource_id=str(hid),
        correlation_id=correlation_id,
        safe_changes={"holiday_date": holiday_date.isoformat(), "name": name},
    )
    return {
        "id": str(hid),
        "holiday_date": holiday_date.isoformat(),
        "name": name,
        "holiday_kind": holiday_kind,
        "location_code": location_code,
        "is_paid": is_paid,
    }


async def record_punch(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    target_employee_id: uuid.UUID | None,
    shift_id: uuid.UUID | None,
    kind: str,
    recorded_at: datetime | None,
    note: str,
    idempotency_key: str,
    correlation_id: str,
) -> tuple[int, dict[str, Any]]:
    """Record a durable punch event and recalculate the materialized AttendanceDay."""
    if target_employee_id is None:
        employee_id = await _load_actor_employee(conn, org_id=actor.org_id, actor=actor)
        is_self = True
        subj_mem = actor.membership_id
        subj_teams = actor.team_ids
    else:
        subj_mem, subj_teams, _ = await _load_subject_scope(
            conn, org_id=actor.org_id, employee_id=target_employee_id
        )
        employee_id = target_employee_id
        is_self = subj_mem == actor.membership_id

    if is_self:
        if not authorize_action(
            actor, "attendance.request", subject_membership_id=subj_mem, subject_team_ids=subj_teams
        ):
            raise DomainError(
                status=403, code="forbidden", message="Missing attendance.request capability."
            )
    else:
        if actor.capabilities.get("attendance.review") != "org":
            raise DomainError(
                status=403,
                code="forbidden",
                message="Only HR can mark punches on behalf of another employee.",
            )

    req_hash = compute_request_hash(
        {
            "employee_id": str(employee_id),
            "shift_id": str(shift_id) if shift_id else None,
            "kind": kind,
        }
    )
    idem = await reserve_idempotency(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        command_name="time.punch.record",
        idempotency_key=idempotency_key,
        request_hash=req_hash,
    )
    if (
        idem.outcome == "replay"
        and idem.response_status is not None
        and idem.response_body is not None
    ):
        return idem.response_status, idem.response_body
    if idem.outcome == "mismatch":
        raise DomainError(
            status=409,
            code="idempotency_conflict",
            message="Idempotency-Key reused with different punch payload.",
        )
    if idem.outcome == "in_progress":
        raise DomainError(status=409, code="idempotency_in_progress", message="Punch in progress.")

    now_utc = (
        recorded_at.astimezone(UTC)
        if recorded_at and recorded_at.tzinfo
        else (recorded_at or datetime.now(UTC))
    )
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=UTC)

    await seed_default_shift_and_leave_policies(conn, org_id=actor.org_id)

    # Resolve shift version
    if shift_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, timezone, start_time, end_time, crosses_midnight,
                       punch_pattern, grace_minutes, break_minutes
                FROM time_shift_version
                WHERE org_id = %s AND id = %s
                """,
                (actor.org_id, shift_id),
            )
            srow = await cur.fetchone()
        if srow is None:
            raise DomainError(status=404, code="not_found", message="Shift version not found.")
    else:
        local_today = now_utc.date()
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT sv.id, sv.timezone, sv.start_time, sv.end_time, sv.crosses_midnight,
                       sv.punch_pattern, sv.grace_minutes, sv.break_minutes
                FROM time_shift_assignment sa
                JOIN time_shift_version sv ON sv.org_id = sa.org_id AND sv.id = sa.shift_version_id
                WHERE sa.org_id = %s AND sa.employee_id = %s
                  AND sa.effective_from <= %s
                  AND (sa.effective_to IS NULL OR sa.effective_to >= %s)
                ORDER BY sa.effective_from DESC LIMIT 1
                """,
                (actor.org_id, employee_id, local_today, local_today),
            )
            srow = await cur.fetchone()
        if srow is None:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, timezone, start_time, end_time, crosses_midnight,
                           punch_pattern, grace_minutes, break_minutes
                    FROM time_shift_version
                    WHERE org_id = %s AND status = 'active'
                    ORDER BY version_number DESC LIMIT 1
                    """,
                    (actor.org_id,),
                )
                srow = await cur.fetchone()
    assert srow is not None
    resolved_shift_id, tz_name, s_start, s_end, crosses_mid, pattern, grace_min, break_min = srow

    work_date = resolve_shift_work_date(
        recorded_at_utc=now_utc,
        tz_name=tz_name,
        shift_start=s_start,
        shift_end=s_end,
        crosses_midnight=bool(crosses_mid),
        grace_minutes=int(grace_min),
    )

    if pattern == "two_punch" and kind in {"break_start", "break_end"}:
        raise DomainError(
            status=422,
            code="unsupported_punch_kind",
            message="Active two_punch shift does not support break punches.",
        )

    day_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_attendance_day (
            id, org_id, employee_id, work_date, shift_version_id, timezone,
            worked_minutes, status, late_minutes, overtime_minutes, version, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, 0, 'present', 0, 0, 1, now())
        ON CONFLICT (org_id, employee_id, work_date) DO NOTHING
        """,
        (day_id, actor.org_id, employee_id, work_date, resolved_shift_id, tz_name),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, first_check_in_at, break_start_at, break_end_at, last_check_out_at
            FROM time_attendance_day
            WHERE org_id = %s AND employee_id = %s AND work_date = %s
            FOR UPDATE
            """,
            (actor.org_id, employee_id, work_date),
        )
        day_row = await cur.fetchone()
    assert day_row is not None
    actual_day_id, cur_in, cur_b_start, cur_b_end, cur_out = day_row

    # Validate sequence rules cleanly
    if kind == "check_in" and cur_in is not None and cur_out is None:
        raise DomainError(
            status=409, code="already_checked_in", message="Already checked in for this work day."
        )
    if kind == "break_start" and (cur_in is None or cur_out is not None or cur_b_start is not None):
        raise DomainError(
            status=409, code="invalid_punch_sequence", message="Must be checked in to start break."
        )
    if kind == "break_end" and (
        cur_b_start is None or cur_b_end is not None or cur_out is not None
    ):
        raise DomainError(
            status=409, code="invalid_punch_sequence", message="Must be on break to end break."
        )
    if kind == "check_out" and cur_in is None:
        raise DomainError(
            status=409, code="missing_check_in", message="Cannot check out before checking in."
        )
    if kind == "check_out" and cur_b_start is not None and cur_b_end is None:
        raise DomainError(
            status=409, code="open_break", message="End break before checking out."
        )

    punch_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_punch_event (
            id, org_id, employee_id, shift_version_id, attendance_day_id,
            work_date, kind, recorded_at, timezone, source, note,
            created_by_membership_id, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now())
        """,
        (
            punch_id,
            actor.org_id,
            employee_id,
            resolved_shift_id,
            actual_day_id,
            work_date,
            kind,
            now_utc,
            tz_name,
            "web" if is_self else "manual_hr",
            note,
            actor.membership_id,
        ),
    )

    next_in = cur_in or (now_utc if kind == "check_in" else None)
    next_bs = cur_b_start or (now_utc if kind == "break_start" else None)
    next_be = cur_b_end or (now_utc if kind == "break_end" else None)
    next_out = now_utc if kind == "check_out" else cur_out

    # Compute exact elapsed UTC minutes (immune to DST clock jumps) minus break
    worked_minutes = 0
    if next_in is not None and next_out is not None and next_out >= next_in:
        total_min = int((next_out - next_in).total_seconds() // 60)
        brk = 0
        if next_bs is not None and next_be is not None and next_be > next_bs:
            brk = int((next_be - next_bs).total_seconds() // 60)
        worked_minutes = max(0, total_min - brk)

    # Scheduled start/end calculation in shift IANA timezone
    tz = validate_timezone_name(tz_name)
    scheduled_start = datetime.combine(work_date, s_start, tzinfo=tz).astimezone(UTC)
    late_minutes = 0
    if next_in is not None:
        diff_min = int((next_in - scheduled_start).total_seconds() // 60)
        if diff_min > int(grace_min):
            late_minutes = diff_min
    day_status = "late" if late_minutes > 0 else "present"

    sched_end_date = work_date + timedelta(days=1) if crosses_mid else work_date
    scheduled_end = datetime.combine(sched_end_date, s_end, tzinfo=tz).astimezone(UTC)
    scheduled_minutes = max(
        0, int((scheduled_end - scheduled_start).total_seconds() // 60) - int(break_min)
    )
    overtime_minutes = max(0, worked_minutes - scheduled_minutes) if next_out else 0

    await conn.execute(
        """
        UPDATE time_attendance_day
        SET first_check_in_at = %s,
            break_start_at = %s,
            break_end_at = %s,
            last_check_out_at = %s,
            worked_minutes = %s,
            status = %s,
            late_minutes = %s,
            overtime_minutes = %s,
            version = version + 1,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (
            next_in,
            next_bs,
            next_be,
            next_out,
            worked_minutes,
            day_status,
            late_minutes,
            overtime_minutes,
            actor.org_id,
            actual_day_id,
        ),
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.request" if is_self else "attendance.review",
        action=f"attendance.punch.{kind}",
        resource_type="attendance_day",
        resource_id=str(actual_day_id),
        correlation_id=correlation_id,
        safe_changes={"work_date": work_date.isoformat(), "kind": kind},
    )
    body = {
        "id": str(punch_id),
        "kind": kind,
        "recorded_at": now_utc.isoformat(),
        "work_date": work_date.isoformat(),
        "attendance_day_id": str(actual_day_id),
        "worked_minutes": worked_minutes,
        "status": day_status,
    }
    assert idem.record_id is not None
    await complete_idempotency(
        conn, record_id=idem.record_id, response_status=201, response_body=body
    )
    return 201, body


async def submit_attendance_correction(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    attendance_day_id: uuid.UUID | None,
    work_date: date | None,
    requested_check_in_at: datetime | None,
    requested_check_out_at: datetime | None,
    reason: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Create a pending attendance correction request for lead/HR review."""
    if not authorize_action(actor, "attendance.request", subject_membership_id=actor.membership_id):
        raise DomainError(
            status=403, code="forbidden", message="Missing attendance.request capability."
        )
    employee_id = await _load_actor_employee(conn, org_id=actor.org_id, actor=actor)
    if attendance_day_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, work_date, employee_id
                FROM time_attendance_day
                WHERE org_id = %s AND id = %s
                """,
                (actor.org_id, attendance_day_id),
            )
            drow = await cur.fetchone()
        if drow is None or drow[2] != employee_id:
            raise DomainError(status=404, code="not_found", message="Attendance day not found.")
        day_id = drow[0]
        target_date = drow[1]
    else:
        target_date = work_date or datetime.now(UTC).date()
        active_shift_id, _ = await seed_default_shift_and_leave_policies(conn, org_id=actor.org_id)
        day_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO time_attendance_day (
                id, org_id, employee_id, work_date, shift_version_id, timezone,
                worked_minutes, status, late_minutes, overtime_minutes, version, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, 'UTC', 0, 'absent', 0, 0, 1, now())
            ON CONFLICT (org_id, employee_id, work_date) DO NOTHING
            """,
            (day_id, actor.org_id, employee_id, target_date, active_shift_id),
        )
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM time_attendance_day "
                "WHERE org_id = %s AND employee_id = %s AND work_date = %s",
                (actor.org_id, employee_id, target_date),
            )
            day_id = (await cur.fetchone())[0]  # type: ignore[index]

    if (
        requested_check_in_at
        and requested_check_out_at
        and requested_check_out_at < requested_check_in_at
    ):
        raise DomainError(
            status=422,
            code="validation_error",
            message="Requested check-out cannot precede check-in.",
        )

    corr_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_attendance_correction (
            id, org_id, employee_id, requester_membership_id, attendance_day_id,
            work_date, requested_check_in_at, requested_check_out_at,
            reason, status, decision_note, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_lead', '', 1, now(), now())
        """,
        (
            corr_id,
            actor.org_id,
            employee_id,
            actor.membership_id,
            day_id,
            target_date,
            requested_check_in_at,
            requested_check_out_at,
            reason,
        ),
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.request",
        action="attendance.correction.submitted",
        resource_type="attendance_correction",
        resource_id=str(corr_id),
        correlation_id=correlation_id,
        safe_changes={"work_date": target_date.isoformat()},
    )
    return {
        "id": str(corr_id),
        "attendance_day_id": str(day_id),
        "work_date": target_date.isoformat(),
        "status": "pending_lead",
        "version": 1,
    }


async def decide_attendance_correction(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    corr_id: uuid.UUID,
    expected_version: int,
    stage: str | None,
    decision: str,
    note: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Advance or reject an attendance correction enforcing team/HR stage and self-approval ban."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, employee_id, requester_membership_id, attendance_day_id,
                   work_date, requested_check_in_at, requested_check_out_at,
                   status, version
            FROM time_attendance_correction
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, corr_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Correction request not found.")
    (
        _id,
        emp_id,
        req_mem_id,
        day_id,
        _work_date,
        req_in,
        req_out,
        cur_status,
        cur_ver,
    ) = row

    subj_mem, subj_teams, _ = await _load_subject_scope(
        conn, org_id=actor.org_id, employee_id=emp_id
    )
    if not authorize_action(
        actor,
        "attendance.review",
        subject_membership_id=subj_mem,
        subject_team_ids=subj_teams,
        is_approval=True,
    ):
        if subj_mem == actor.membership_id:
            raise DomainError(
                status=403,
                code="self_approval_forbidden",
                message="You cannot approve or reject your own attendance correction.",
            )
        raise DomainError(
            status=403, code="forbidden", message="Missing attendance.review permission for scope."
        )

    if int(cur_ver) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Correction version conflict: expected {cur_ver}, got {expected_version}.",
        )
    if cur_status in {"approved", "rejected", "withdrawn"}:
        raise DomainError(
            status=409,
            code="invalid_correction_state",
            message=f"Correction is already {cur_status}.",
        )

    is_hr_reviewer = actor.capabilities.get("attendance.review") == "org"
    resolved_stage = stage or ("hr" if cur_status == "pending_hr" else "lead")

    if resolved_stage == "hr" and not is_hr_reviewer:
        raise DomainError(
            status=403,
            code="forbidden",
            message="Only org HR reviewer can complete final HR stage.",
        )

    if decision == "reject":
        next_status = "rejected"
    elif resolved_stage == "lead" and cur_status == "pending_lead":
        next_status = "pending_hr"
    elif resolved_stage == "hr" and cur_status in {"pending_hr", "pending_lead"}:
        next_status = "approved"
    else:
        raise DomainError(
            status=409,
            code="invalid_stage_transition",
            message=f"Cannot run stage '{resolved_stage}' from status '{cur_status}'.",
        )

    if resolved_stage == "lead":
        await conn.execute(
            """
            UPDATE time_attendance_correction
            SET status = %s, lead_reviewer_membership_id = %s, lead_reviewed_at = now(),
                decision_note = %s, version = version + 1, updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (next_status, actor.membership_id, note, actor.org_id, corr_id),
        )
    else:
        await conn.execute(
            """
            UPDATE time_attendance_correction
            SET status = %s, hr_reviewer_membership_id = %s, hr_reviewed_at = now(),
                decision_note = %s, version = version + 1, updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (next_status, actor.membership_id, note, actor.org_id, corr_id),
        )

    if next_status == "approved":
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT first_check_in_at, last_check_out_at, break_start_at, break_end_at
                FROM time_attendance_day
                WHERE org_id = %s AND id = %s
                FOR UPDATE
                """,
                (actor.org_id, day_id),
            )
            drow = await cur.fetchone()
        assert drow is not None
        final_in = req_in or drow[0]
        final_out = req_out or drow[1]
        worked_minutes = 0
        if final_in and final_out and final_out >= final_in:
            total_m = int((final_out - final_in).total_seconds() // 60)
            brk = 0
            if drow[2] and drow[3] and drow[3] > drow[2]:
                brk = int((drow[3] - drow[2]).total_seconds() // 60)
            worked_minutes = max(0, total_m - brk)

        await conn.execute(
            """
            UPDATE time_attendance_day
            SET first_check_in_at = %s,
                last_check_out_at = %s,
                worked_minutes = %s,
                status = CASE WHEN %s IS NOT NULL THEN 'present' ELSE status END,
                version = version + 1,
                updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (final_in, final_out, worked_minutes, final_in, actor.org_id, day_id),
        )

    await _enqueue_in_app_notification(
        conn,
        org_id=actor.org_id,
        recipient_membership_id=req_mem_id,
        category="attendance",
        title="Attendance correction updated",
        summary=f"Your attendance correction moved to '{next_status}'.",
        action_href="/attendance",
        logical_event_id=f"att-corr:{corr_id}:{next_status}",
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.review",
        action=f"attendance.correction.{decision}",
        resource_type="attendance_correction",
        resource_id=str(corr_id),
        correlation_id=correlation_id,
        safe_changes={"stage": resolved_stage, "next_status": next_status},
    )
    return {"id": str(corr_id), "status": next_status, "version": int(cur_ver) + 1}


async def accrue_leave_days(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    employee_id: uuid.UUID,
    leave_type: str,
    days: Decimal,
    source_id: str,
    note: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Add an idempotent leave accrual entry to an employee's ledger."""
    if actor.capabilities.get("leave.review") != "org":
        raise DomainError(
            status=403, code="forbidden", message="Only org HR can accrue leave balances."
        )
    await _load_subject_scope(conn, org_id=actor.org_id, employee_id=employee_id)
    await seed_default_shift_and_leave_policies(conn, org_id=actor.org_id)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO time_leave_ledger_entry (
                id, org_id, employee_id, leave_type, entry_kind, delta_days,
                source_type, source_id, note, created_at
            )
            VALUES (%s, %s, %s, %s, 'accrual', %s, 'accrual_run', %s, %s, now())
            ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
            RETURNING id
            """,
            (uuid.uuid4(), actor.org_id, employee_id, leave_type, days, source_id, note),
        )
        inserted = await cur.fetchone()
    if inserted is not None:
        await bump_time_epoch(conn, actor.org_id)
        await record_audit_event(
            conn,
            org_id=actor.org_id,
            classification="hr",
            actor_user_id=user_id,
            actor_membership_id=actor.membership_id,
            effective_capability="leave.review",
            action="leave.accrued",
            resource_type="employee",
            resource_id=str(employee_id),
            correlation_id=correlation_id,
            safe_changes={"leave_type": leave_type, "days": str(days)},
        )
    return {
        "employee_id": str(employee_id),
        "leave_type": leave_type,
        "days": str(days),
        "applied": inserted is not None,
    }


async def _compute_leave_days_and_available(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    employee_id: uuid.UUID,
    leave_type: str,
    start_date: date,
    end_date: date,
    portion: str,
) -> tuple[Decimal, Decimal, uuid.UUID]:
    """Compute working days (skipping weekends/holidays) and current available balance."""
    _, policies = await seed_default_shift_and_leave_policies(conn, org_id=org_id)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, allow_half_day
            FROM time_leave_policy_version
            WHERE org_id = %s AND leave_type = %s AND status = 'active'
            ORDER BY version_number DESC LIMIT 1
            """,
            (org_id, leave_type),
        )
        prow = await cur.fetchone()
    policy_id = prow[0] if prow else policies[leave_type]
    allow_half = bool(prow[1]) if prow else True

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT holiday_date FROM time_holiday_calendar
            WHERE org_id = %s AND holiday_date BETWEEN %s AND %s
            """,
            (org_id, start_date, end_date),
        )
        holidays = {r[0] for r in await cur.fetchall()}

    if portion in {"half_day_am", "half_day_pm"}:
        if not allow_half or start_date != end_date:
            raise DomainError(
                status=422,
                code="validation_error",
                message="Half-day leave applies to a single working date.",
            )
        if start_date.weekday() >= 5 or start_date in holidays:
            raise DomainError(
                status=422,
                code="non_working_date",
                message="Selected date is a weekend or holiday.",
            )
        requested_days = Decimal("0.50")
    else:
        count = 0
        cur_day = start_date
        while cur_day <= end_date:
            if cur_day.weekday() < 5 and cur_day not in holidays:
                count += 1
            cur_day += timedelta(days=1)
        if count <= 0:
            raise DomainError(
                status=422,
                code="non_working_date",
                message="Selected date range contains no working days.",
            )
        requested_days = Decimal(count).quantize(Decimal("0.01"))

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN entry_kind = 'accrual' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'reservation' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'release' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'deduction' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'reversal' THEN delta_days ELSE 0 END), 0)
            FROM time_leave_ledger_entry
            WHERE org_id = %s AND employee_id = %s AND leave_type = %s
            """,
            (org_id, employee_id, leave_type),
        )
        b = await cur.fetchone()
    assert b is not None
    accrued, reserved, released, deducted, reversed_d = (Decimal(x) for x in b)
    net_reserved = max(Decimal("0.00"), reserved - released)
    net_used = max(Decimal("0.00"), deducted - reversed_d)
    available = accrued - net_reserved - net_used
    return requested_days, available, policy_id


async def submit_leave_request(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    target_employee_id: uuid.UUID | None,
    leave_type: str,
    start_date: date,
    end_date: date,
    portion: str,
    reason: str,
    idempotency_key: str,
    correlation_id: str,
) -> tuple[int, dict[str, Any]]:
    """Submit a leave request while serializing concurrent balance reservations."""
    if end_date < start_date:
        raise DomainError(
            status=422, code="validation_error", message="end_date cannot precede start_date."
        )

    if target_employee_id is None:
        employee_id = await _load_actor_employee(conn, org_id=actor.org_id, actor=actor)
        subj_mem = actor.membership_id
        subj_teams = actor.team_ids
    else:
        subj_mem, subj_teams, _ = await _load_subject_scope(
            conn, org_id=actor.org_id, employee_id=target_employee_id
        )
        employee_id = target_employee_id

    if not authorize_action(
        actor, "leave.request", subject_membership_id=subj_mem, subject_team_ids=subj_teams
    ):
        raise DomainError(status=403, code="forbidden", message="Missing leave.request capability.")

    req_hash = compute_request_hash(
        {
            "employee_id": str(employee_id),
            "leave_type": leave_type,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "portion": portion,
        }
    )
    idem = await reserve_idempotency(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        command_name="time.leave.request",
        idempotency_key=idempotency_key,
        request_hash=req_hash,
    )
    if (
        idem.outcome == "replay"
        and idem.response_status is not None
        and idem.response_body is not None
    ):
        return idem.response_status, idem.response_body
    if idem.outcome == "mismatch":
        raise DomainError(
            status=409,
            code="idempotency_conflict",
            message="Idempotency-Key reused with different leave request.",
        )

    # Lock employee aggregate row so concurrent leave submissions serialize balance checks!
    await conn.execute(
        "SELECT id FROM people_employee WHERE org_id = %s AND id = %s FOR UPDATE",
        (actor.org_id, employee_id),
    )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT 1 FROM time_leave_request
            WHERE org_id = %s AND employee_id = %s
              AND status IN ('pending', 'approved')
              AND daterange(start_date, end_date, '[]') && daterange(%s, %s, '[]')
            """,
            (actor.org_id, employee_id, start_date, end_date),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="leave_overlap",
                message="Overlapping pending or approved leave already exists.",
            )

    requested_days, available, policy_id = await _compute_leave_days_and_available(
        conn,
        org_id=actor.org_id,
        employee_id=employee_id,
        leave_type=leave_type,
        start_date=start_date,
        end_date=end_date,
        portion=portion,
    )
    if leave_type != "unpaid" and requested_days > available:
        raise DomainError(
            status=409,
            code="insufficient_leave_balance",
            message=f"Requested {requested_days} day(s), available {available} day(s).",
        )

    req_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO time_leave_request (
            id, org_id, employee_id, requester_membership_id, leave_policy_version_id,
            leave_type, start_date, end_date, portion, requested_days,
            reason, status, decision_note, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending', '', 1, now(), now())
        """,
        (
            req_id,
            actor.org_id,
            employee_id,
            subj_mem or actor.membership_id,
            policy_id,
            leave_type,
            start_date,
            end_date,
            portion,
            requested_days,
            reason,
        ),
    )
    if leave_type != "unpaid":
        await conn.execute(
            """
            INSERT INTO time_leave_ledger_entry (
                id, org_id, employee_id, leave_type, entry_kind, delta_days,
                source_type, source_id, note, created_at
            )
            VALUES (
                %s, %s, %s, %s, 'reservation', %s, 'leave_request', %s, 'Pending leave hold', now()
            )
            """,
            (uuid.uuid4(), actor.org_id, employee_id, leave_type, requested_days, str(req_id)),
        )

    await enqueue_outbox_event(
        conn,
        org_id=actor.org_id,
        logical_event_id=f"leave-requested:{actor.org_id}:{req_id}",
        event_type="time.leave.requested",
        payload={"leave_request_id": str(req_id), "leave_type": leave_type},
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="leave.request",
        action="leave.requested",
        resource_type="leave_request",
        resource_id=str(req_id),
        correlation_id=correlation_id,
        safe_changes={"leave_type": leave_type, "requested_days": str(requested_days)},
    )
    body = {
        "id": str(req_id),
        "leave_type": leave_type,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "requested_days": str(requested_days),
        "status": "pending",
        "version": 1,
    }
    assert idem.record_id is not None
    await complete_idempotency(
        conn, record_id=idem.record_id, response_status=201, response_body=body
    )
    return 201, body


async def decide_leave_request(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    req_id: uuid.UUID,
    expected_version: int,
    decision: str,
    note: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Approve, reject, or cancel leave request with ledger release/deduction/reversal."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, employee_id, requester_membership_id, leave_type,
                   start_date, end_date, requested_days, status, version
            FROM time_leave_request
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, req_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Leave request not found.")
    _id, emp_id, req_mem_id, leave_type, start_dt, end_dt, req_days, cur_status, cur_ver = row

    subj_mem, subj_teams, _ = await _load_subject_scope(
        conn, org_id=actor.org_id, employee_id=emp_id
    )
    is_requester = subj_mem == actor.membership_id

    if decision == "cancel":
        if not (is_requester or actor.capabilities.get("leave.review") == "org"):
            raise DomainError(
                status=403, code="forbidden", message="Only requester or org HR can cancel."
            )
    else:
        if not authorize_action(
            actor,
            "leave.review",
            subject_membership_id=subj_mem,
            subject_team_ids=subj_teams,
            is_approval=True,
        ):
            if is_requester:
                raise DomainError(
                    status=403,
                    code="self_approval_forbidden",
                    message="Employees cannot approve or reject their own leave request.",
                )
            raise DomainError(
                status=403, code="forbidden", message="Missing leave.review permission for scope."
            )

    if int(cur_ver) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Leave version conflict: expected {cur_ver}, got {expected_version}.",
        )

    await conn.execute(
        "SELECT id FROM people_employee WHERE org_id = %s AND id = %s FOR UPDATE",
        (actor.org_id, emp_id),
    )

    if decision in {"approve", "reject"} and cur_status != "pending":
        raise DomainError(
            status=409,
            code="invalid_leave_state",
            message=f"Cannot {decision} leave in status '{cur_status}'.",
        )
    if decision == "cancel" and cur_status not in {"pending", "approved"}:
        raise DomainError(
            status=409,
            code="invalid_leave_state",
            message=f"Cannot cancel leave in status '{cur_status}'.",
        )

    next_status = {"approve": "approved", "reject": "rejected", "cancel": "cancelled"}[decision]
    await conn.execute(
        """
        UPDATE time_leave_request
        SET status = %s, reviewer_membership_id = %s, reviewed_at = now(),
            decision_note = %s, version = version + 1, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_status, actor.membership_id, note, actor.org_id, req_id),
    )

    if leave_type != "unpaid":
        if decision == "approve":
            await conn.execute(
                """
                INSERT INTO time_leave_ledger_entry (
                    id, org_id, employee_id, leave_type, entry_kind, delta_days,
                    source_type, source_id, note, created_at
                )
                VALUES
                    (
                        %s, %s, %s, %s, 'release', %s, 'leave_request', %s,
                        'Release on approval', now()
                    ),
                    (
                        %s, %s, %s, %s, 'deduction', %s, 'leave_request', %s,
                        'Approved leave deduction', now()
                    )
                ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
                """,
                (
                    uuid.uuid4(),
                    actor.org_id,
                    emp_id,
                    leave_type,
                    req_days,
                    str(req_id),
                    uuid.uuid4(),
                    actor.org_id,
                    emp_id,
                    leave_type,
                    req_days,
                    str(req_id),
                ),
            )
        elif decision in {"reject", "cancel"} and cur_status == "pending":
            await conn.execute(
                """
                INSERT INTO time_leave_ledger_entry (
                    id, org_id, employee_id, leave_type, entry_kind, delta_days,
                    source_type, source_id, note, created_at
                )
                VALUES (
                    %s, %s, %s, %s, 'release', %s, 'leave_request', %s,
                    'Release on reject/cancel', now()
                )
                ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
                """,
                (uuid.uuid4(), actor.org_id, emp_id, leave_type, req_days, str(req_id)),
            )
        elif decision == "cancel" and cur_status == "approved":
            await conn.execute(
                """
                INSERT INTO time_leave_ledger_entry (
                    id, org_id, employee_id, leave_type, entry_kind, delta_days,
                    source_type, source_id, note, created_at
                )
                VALUES (
                    %s, %s, %s, %s, 'reversal', %s, 'leave_request', %s,
                    'Approved leave cancelled', now()
                )
                ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
                """,
                (uuid.uuid4(), actor.org_id, emp_id, leave_type, req_days, str(req_id)),
            )

    if decision == "approve":
        cur_d = start_dt
        while cur_d <= end_dt:
            if cur_d.weekday() < 5:
                await conn.execute(
                    """
                    INSERT INTO time_attendance_day (
                        id, org_id, employee_id, work_date, timezone, worked_minutes,
                        status, late_minutes, overtime_minutes, version, updated_at
                    )
                    VALUES (%s, %s, %s, %s, 'UTC', 0, 'leave', 0, 0, 1, now())
                    ON CONFLICT (org_id, employee_id, work_date) DO UPDATE
                    SET status = 'leave',
                        version = time_attendance_day.version + 1,
                        updated_at = now()
                    """,
                    (uuid.uuid4(), actor.org_id, emp_id, cur_d),
                )
            cur_d += timedelta(days=1)

    await _enqueue_in_app_notification(
        conn,
        org_id=actor.org_id,
        recipient_membership_id=req_mem_id,
        category="leave",
        title="Leave request updated",
        summary=f"Leave request status updated to '{next_status}'.",
        action_href="/leave",
        logical_event_id=f"leave-dec:{req_id}:{next_status}",
    )
    await bump_time_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="leave.review",
        action=f"leave.request.{decision}",
        resource_type="leave_request",
        resource_id=str(req_id),
        correlation_id=correlation_id,
        safe_changes={"next_status": next_status, "days": str(req_days)},
    )
    return {"id": str(req_id), "status": next_status, "version": int(cur_ver) + 1}
