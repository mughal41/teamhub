"""Async HTTP handlers for Timekeeping (shifts, holidays, punches, corrections, leave)."""

from __future__ import annotations

import uuid
from datetime import date

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.identity.api import authenticate_request
from apps.people.api import (
    _domain_err,
    _parse_if_match,
    _parse_uuid_param,
    _require_idempotency_key,
)
from apps.people.services import DomainError
from apps.platform.db import acquire_connection
from apps.platform.http import error_response, get_request_id, parse_json_body
from apps.tenancy.policies import authorize_action, load_effective_actor_context
from apps.timekeeping.projections import (
    get_scoped_leave_balances,
    list_scoped_attendance_days,
    list_scoped_corrections,
    list_scoped_leave_requests,
)
from apps.timekeeping.schemas import (
    AccrueLeaveRequest,
    AssignShiftRequest,
    CorrectionDecisionRequest,
    CreateHolidayRequest,
    CreateLeavePolicyRequest,
    CreateLeaveRequest,
    CreateShiftRequest,
    LeaveDecisionRequest,
    RecordPunchRequest,
    SubmitCorrectionRequest,
)
from apps.timekeeping.services import (
    accrue_leave_days,
    assign_employee_shift,
    create_holiday,
    create_shift_version,
    decide_attendance_correction,
    decide_leave_request,
    record_punch,
    seed_default_shift_and_leave_policies,
    submit_attendance_correction,
    submit_leave_request,
)


def _parse_iso_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


async def shifts_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create versioned shifts in org_id."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        async with acquire_connection() as conn:
            async with conn.transaction():
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=session.user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if actor.capabilities.get("attendance.read", "none") == "none":
                    return error_response(
                        request, status=403, code="forbidden", message="Missing attendance.read."
                    )
                await seed_default_shift_and_leave_policies(conn, org_id=org_id)
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id, code, name, version_number, timezone, start_time, end_time,
                               crosses_midnight, punch_pattern, grace_minutes, break_minutes, status
                        FROM time_shift_version
                        WHERE org_id = %s AND status = 'active'
                        ORDER BY name ASC, version_number DESC
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        items = [
            {
                "id": str(r[0]),
                "code": r[1],
                "name": r[2],
                "version_number": int(r[3]),
                "timezone": r[4],
                "start_time": r[5].isoformat(),
                "end_time": r[6].isoformat(),
                "crosses_midnight": bool(r[7]),
                "punch_pattern": r[8],
                "grace_minutes": int(r[9]),
                "break_minutes": int(r[10]),
                "status": r[11],
            }
            for r in rows
        ]
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, CreateShiftRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await create_shift_version(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    code=payload.code,
                    name=payload.name,
                    timezone_name=payload.timezone,
                    start_time=payload.start_time,
                    end_time=payload.end_time,
                    crosses_midnight=payload.crosses_midnight,
                    punch_pattern=payload.punch_pattern,
                    grace_minutes=payload.grace_minutes,
                    break_minutes=payload.break_minutes,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=201)


async def shift_assign_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Assign an effective-dated shift version to an employee."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, AssignShiftRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await assign_employee_shift(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    employee_id=payload.employee_id,
                    shift_version_id=payload.shift_version_id,
                    effective_from=payload.effective_from,
                    effective_to=payload.effective_to,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def holidays_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create organization holiday calendar entries."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        async with acquire_connection() as conn:
            async with conn.transaction():
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=session.user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if (
                    actor.capabilities.get("attendance.read", "none") == "none"
                    and actor.capabilities.get("leave.read", "none") == "none"
                ):
                    return error_response(
                        request, status=403, code="forbidden", message="Missing time read access."
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id, holiday_date, name, holiday_kind, location_code, is_paid
                        FROM time_holiday_calendar
                        WHERE org_id = %s
                        ORDER BY holiday_date ASC
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        return JsonResponse(
            {
                "items": [
                    {
                        "id": str(r[0]),
                        "holiday_date": r[1].isoformat(),
                        "name": r[2],
                        "holiday_kind": r[3],
                        "location_code": r[4],
                        "is_paid": bool(r[5]),
                    }
                    for r in rows
                ],
                "next_cursor": None,
            },
            status=200,
        )

    payload, body_err = parse_json_body(request, CreateHolidayRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await create_holiday(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    holiday_date=payload.holiday_date,
                    name=payload.name,
                    holiday_kind=payload.holiday_kind,
                    location_code=payload.location_code,
                    is_paid=payload.is_paid,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def attendance_days_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped attendance days with shared policy-scoped KPI counts."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    date_from = _parse_iso_date(request.GET.get("date_from"))
    date_to = _parse_iso_date(request.GET.get("date_to"))
    status_filter = request.GET.get("status") or None
    search = request.GET.get("search", "")

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if actor.capabilities.get("attendance.read", "none") == "none":
                return error_response(
                    request, status=403, code="forbidden", message="Missing attendance.read."
                )
            data = await list_scoped_attendance_days(
                conn,
                actor=actor,
                date_from=date_from,
                date_to=date_to,
                status_filter=status_filter,
                search=search,
            )
    return JsonResponse(data, status=200)


async def attendance_punches_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Record an idempotent check-in, break, or check-out punch."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    idem_key, key_err = _require_idempotency_key(request)
    if key_err is not None or idem_key is None:
        return key_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, RecordPunchRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                status_code, body = await record_punch(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    target_employee_id=payload.employee_id,
                    shift_id=payload.shift_id,
                    kind=payload.kind,
                    recorded_at=payload.recorded_at,
                    note=payload.note,
                    idempotency_key=idem_key,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(body, status=status_code)


async def attendance_corrections_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List or submit attendance correction requests."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        async with acquire_connection() as conn:
            async with conn.transaction():
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=session.user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if actor.capabilities.get("attendance.read", "none") == "none":
                    return error_response(
                        request, status=403, code="forbidden", message="Missing attendance.read."
                    )
                items = await list_scoped_corrections(conn, actor=actor)
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, SubmitCorrectionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await submit_attendance_correction(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    attendance_day_id=payload.attendance_day_id,
                    work_date=payload.work_date,
                    requested_check_in_at=payload.requested_check_in_at,
                    requested_check_out_at=payload.requested_check_out_at,
                    reason=payload.reason,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def attendance_correction_decision_view(
    request: HttpRequest, org_id: uuid.UUID, corr_id: uuid.UUID
) -> HttpResponse:
    """Team Lead or HR decision on an attendance correction."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    expected_ver, ver_err = _parse_if_match(request)
    if ver_err is not None or expected_ver is None:
        return ver_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, CorrectionDecisionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await decide_attendance_correction(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    corr_id=corr_id,
                    expected_version=expected_ver,
                    stage=payload.stage,
                    decision=payload.decision,
                    note=payload.note,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=200)


async def leave_policies_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or version organization leave policies."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        async with acquire_connection() as conn:
            async with conn.transaction():
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=session.user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if actor.capabilities.get("leave.read", "none") == "none":
                    return error_response(
                        request, status=403, code="forbidden", message="Missing leave.read."
                    )
                await seed_default_shift_and_leave_policies(conn, org_id=org_id)
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT id, leave_type, name, version_number,
                               annual_allowance_days, allow_half_day, requires_hr_final, status
                        FROM time_leave_policy_version
                        WHERE org_id = %s AND status = 'active'
                        ORDER BY leave_type ASC, version_number DESC
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        return JsonResponse(
            {
                "items": [
                    {
                        "id": str(r[0]),
                        "leave_type": r[1],
                        "name": r[2],
                        "version_number": int(r[3]),
                        "annual_allowance_days": str(r[4]),
                        "allow_half_day": bool(r[5]),
                        "requires_hr_final": bool(r[6]),
                        "status": r[7],
                    }
                    for r in rows
                ],
                "next_cursor": None,
            },
            status=200,
        )

    payload, body_err = parse_json_body(request, CreateLeavePolicyRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not (
                authorize_action(actor, "leave.review")
                and actor.capabilities.get("leave.review") == "org"
            ):
                return error_response(
                    request, status=403, code="forbidden", message="Only HR manages leave policies."
                )
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT COALESCE(MAX(version_number), 0) FROM time_leave_policy_version "
                    "WHERE org_id = %s AND leave_type = %s",
                    (org_id, payload.leave_type),
                )
                next_ver = int((await cur.fetchone())[0]) + 1  # type: ignore[index]
            pol_id = uuid.uuid4()
            await conn.execute(
                "UPDATE time_leave_policy_version SET status = 'archived' "
                "WHERE org_id = %s AND leave_type = %s AND status = 'active'",
                (org_id, payload.leave_type),
            )
            await conn.execute(
                """
                INSERT INTO time_leave_policy_version (
                    id, org_id, leave_type, name, version_number,
                    annual_allowance_days, allow_half_day, requires_hr_final, status, created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'active', now())
                """,
                (
                    pol_id,
                    org_id,
                    payload.leave_type,
                    payload.name,
                    next_ver,
                    payload.annual_allowance_days,
                    payload.allow_half_day,
                    payload.requires_hr_final,
                ),
            )
    return JsonResponse(
        {
            "id": str(pol_id),
            "leave_type": payload.leave_type,
            "version_number": next_ver,
        },
        status=201,
    )


async def leave_balances_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return scoped leave balances derived from the ledger."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    emp_raw = request.GET.get("employee_id")
    emp_id = _parse_uuid_param(emp_raw)
    if emp_raw and emp_id is None:
        return error_response(
            request, status=422, code="validation_error", message="Invalid employee_id."
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if actor.capabilities.get("leave.read", "none") == "none":
                return error_response(
                    request, status=403, code="forbidden", message="Missing leave.read."
                )
            data = await get_scoped_leave_balances(
                conn, actor=actor, target_employee_id=emp_id
            )
    return JsonResponse(data, status=200)


async def leave_accruals_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Accrue leave days into an employee's ledger idempotently."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, AccrueLeaveRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await accrue_leave_days(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    employee_id=payload.employee_id,
                    leave_type=payload.leave_type,
                    days=payload.days,
                    source_id=payload.source_id,
                    note=payload.note,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201 if res["applied"] else 200)


async def leave_requests_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped leave requests + counts, or submit a new leave request."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        status_filter = request.GET.get("status") or None
        search = request.GET.get("search", "")
        async with acquire_connection() as conn:
            async with conn.transaction():
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=session.user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if actor.capabilities.get("leave.read", "none") == "none":
                    return error_response(
                        request, status=403, code="forbidden", message="Missing leave.read."
                    )
                data = await list_scoped_leave_requests(
                    conn, actor=actor, status_filter=status_filter, search=search
                )
        return JsonResponse(data, status=200)

    idem_key, key_err = _require_idempotency_key(request)
    if key_err is not None or idem_key is None:
        return key_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, CreateLeaveRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                status_code, body = await submit_leave_request(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    target_employee_id=payload.employee_id,
                    leave_type=payload.leave_type,
                    start_date=payload.start_date,
                    end_date=payload.end_date,
                    portion=payload.portion,
                    reason=payload.reason,
                    idempotency_key=idem_key,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(body, status=status_code)


async def leave_request_decision_view(
    request: HttpRequest, org_id: uuid.UUID, req_id: uuid.UUID
) -> HttpResponse:
    """Approve, reject, or cancel a leave request."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    expected_ver, ver_err = _parse_if_match(request)
    if ver_err is not None or expected_ver is None:
        return ver_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, LeaveDecisionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await decide_leave_request(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    req_id=req_id,
                    expected_version=expected_ver,
                    decision=payload.decision,
                    note=payload.note,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=200)
