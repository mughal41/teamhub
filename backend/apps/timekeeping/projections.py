"""Scoped projections, shared KPI counts, and epoch-cached reads for Timekeeping."""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal
from typing import Any

from psycopg import AsyncConnection

from apps.people.projections import _build_scope_where
from apps.platform.cache import build_cache_key, get_all_tenant_epochs, scoped_read_cache
from apps.tenancy.policies import ActorContext, authorize_action
from apps.timekeeping.services import seed_default_shift_and_leave_policies


async def list_scoped_attendance_days(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    date_from: date | None = None,
    date_to: date | None = None,
    status_filter: str | None = None,
    search: str = "",
    limit: int = 30,
) -> dict[str, Any]:
    """Return scoped attendance days and counts derived from the identical SQL predicate."""
    auth_e, people_e, time_e, _ = await get_all_tenant_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="time.attendance.days",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=time_e,
        params={
            "date_from": date_from.isoformat() if date_from else "",
            "date_to": date_to.isoformat() if date_to else "",
            "status": status_filter or "",
            "search": search.strip().lower(),
            "limit": limit,
        },
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    scope_sql, scope_params = _build_scope_where(
        actor, alias="e", capability="attendance.read"
    )
    clauses: list[str] = ["ad.org_id = %s", scope_sql]
    params: list[Any] = [actor.org_id, *scope_params]

    if date_from is not None:
        clauses.append("ad.work_date >= %s")
        params.append(date_from)
    if date_to is not None:
        clauses.append("ad.work_date <= %s")
        params.append(date_to)
    if status_filter:
        clauses.append("ad.status = %s")
        params.append(status_filter)
    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(e.full_name ILIKE %s OR e.employee_number ILIKE %s)")
        params.extend([like, like])

    where_sql = " AND ".join(clauses)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT ad.status, COUNT(*), COALESCE(SUM(ad.worked_minutes), 0)
            FROM time_attendance_day ad
            JOIN people_employee e ON e.org_id = ad.org_id AND e.id = ad.employee_id
            WHERE {where_sql}
            GROUP BY ad.status
            """,
            params,
        )
        stat_rows = await cur.fetchall()

        await cur.execute(
            f"""
            SELECT
                ad.id, ad.employee_id, e.full_name, e.employee_number, e.membership_id,
                ad.work_date, ad.timezone, ad.first_check_in_at, ad.break_start_at,
                ad.break_end_at, ad.last_check_out_at, ad.worked_minutes,
                ad.status, ad.late_minutes, ad.overtime_minutes, ad.version
            FROM time_attendance_day ad
            JOIN people_employee e ON e.org_id = ad.org_id AND e.id = ad.employee_id
            WHERE {where_sql}
            ORDER BY ad.work_date DESC, e.full_name ASC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    by_status: dict[str, int] = {}
    total_worked = 0
    for st, cnt, wmin in stat_rows:
        by_status[str(st)] = int(cnt)
        total_worked += int(wmin)
    total = sum(by_status.values())

    items = [
        {
            "id": str(r[0]),
            "employee_id": str(r[1]),
            "employee_name": r[2],
            "employee_number": r[3],
            "is_self": r[4] == actor.membership_id if r[4] else False,
            "work_date": r[5].isoformat(),
            "timezone": r[6],
            "first_check_in_at": r[7].isoformat() if r[7] else None,
            "break_start_at": r[8].isoformat() if r[8] else None,
            "break_end_at": r[9].isoformat() if r[9] else None,
            "last_check_out_at": r[10].isoformat() if r[10] else None,
            "worked_minutes": int(r[11]),
            "status": r[12],
            "late_minutes": int(r[13]),
            "overtime_minutes": int(r[14]),
            "version": int(r[15]),
        }
        for r in rows
    ]

    result = {
        "items": items,
        "next_cursor": None,
        "counts": {
            "total": total,
            "by_status": by_status,
            "avg_worked_minutes": round(total_worked / total) if total else 0,
        },
    }
    scoped_read_cache.set(cache_key, result)
    return result


async def list_scoped_corrections(
    conn: AsyncConnection, *, actor: ActorContext
) -> list[dict[str, Any]]:
    """List scoped attendance corrections with reason redaction for non-review supervisors."""
    scope_sql, scope_params = _build_scope_where(
        actor, alias="e", capability="attendance.read"
    )
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                c.id, c.employee_id, e.full_name, e.employee_number,
                e.membership_id, e.primary_team_id, c.attendance_day_id, c.work_date,
                c.requested_check_in_at, c.requested_check_out_at, c.reason,
                c.status, c.decision_note, c.version, c.created_at
            FROM time_attendance_correction c
            JOIN people_employee e ON e.org_id = c.org_id AND e.id = c.employee_id
            WHERE c.org_id = %s AND {scope_sql}
            ORDER BY c.created_at DESC
            LIMIT 100
            """,
            [actor.org_id, *scope_params],
        )
        rows = await cur.fetchall()

    items: list[dict[str, Any]] = []
    for r in rows:
        subj_mem = r[4]
        is_self = subj_mem == actor.membership_id if subj_mem else False
        teams = frozenset([r[5]]) if r[5] else frozenset()
        can_review = authorize_action(
            actor,
            "attendance.review",
            subject_membership_id=subj_mem,
            subject_team_ids=teams,
            is_approval=True,
        )
        redact_reason = (
            not is_self
            and not can_review
            and actor.capabilities.get("attendance.read") == "assigned_juniors"
        )
        items.append(
            {
                "id": str(r[0]),
                "employee_id": str(r[1]),
                "employee_name": r[2],
                "employee_number": r[3],
                "is_self": is_self,
                "attendance_day_id": str(r[6]),
                "work_date": r[7].isoformat(),
                "requested_check_in_at": r[8].isoformat() if r[8] else None,
                "requested_check_out_at": r[9].isoformat() if r[9] else None,
                "reason": "[Reason omitted for scope]" if redact_reason else r[10],
                "status": r[11],
                "decision_note": r[12],
                "version": int(r[13]),
                "created_at": r[14].isoformat(),
                "can_review": bool(can_review and r[11] in {"pending_lead", "pending_hr"}),
            }
        )
    return items


async def get_scoped_leave_balances(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    target_employee_id: uuid.UUID | None = None,
) -> dict[str, Any]:
    """Return scoped leave balances derived from policy versions and immutable ledger."""
    await seed_default_shift_and_leave_policies(conn, org_id=actor.org_id)
    if target_employee_id is None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, membership_id, primary_team_id, full_name FROM people_employee "
                "WHERE org_id = %s AND membership_id = %s",
                (actor.org_id, actor.membership_id),
            )
            erow = await cur.fetchone()
        if erow is None:
            return {"employee_id": None, "balances": []}
        emp_id = erow[0]
    else:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id, membership_id, primary_team_id FROM people_employee "
                "WHERE org_id = %s AND id = %s",
                (actor.org_id, target_employee_id),
            )
            erow = await cur.fetchone()
        if erow is None:
            return {"employee_id": None, "balances": []}
        teams = frozenset([erow[2]]) if erow[2] else frozenset()
        if not authorize_action(
            actor,
            "leave.read",
            subject_membership_id=erow[1],
            subject_team_ids=teams,
        ):
            return {"employee_id": None, "balances": []}
        emp_id = erow[0]

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT DISTINCT ON (leave_type)
                id, leave_type, name, annual_allowance_days, allow_half_day
            FROM time_leave_policy_version
            WHERE org_id = %s AND status = 'active'
            ORDER BY leave_type ASC, version_number DESC
            """,
            (actor.org_id,),
        )
        policies = await cur.fetchall()

        await cur.execute(
            """
            SELECT
                leave_type,
                COALESCE(SUM(CASE WHEN entry_kind = 'accrual' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'reservation' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'release' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'deduction' THEN delta_days ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN entry_kind = 'reversal' THEN delta_days ELSE 0 END), 0)
            FROM time_leave_ledger_entry
            WHERE org_id = %s AND employee_id = %s
            GROUP BY leave_type
            """,
            (actor.org_id, emp_id),
        )
        ledger_rows = await cur.fetchall()

    ledger_map = {str(r[0]): r[1:] for r in ledger_rows}
    balances = []
    for _pid, ltype, name, allow_days, half_ok in policies:
        raw = ledger_map.get(str(ltype), (0, 0, 0, 0, 0))
        accrued, res, rel, ded, rev = (Decimal(x) for x in raw)
        net_reserved = max(Decimal("0.00"), res - rel)
        net_used = max(Decimal("0.00"), ded - rev)
        available = accrued - net_reserved - net_used
        balances.append(
            {
                "leave_type": ltype,
                "policy_name": name,
                "annual_allowance_days": str(allow_days),
                "allow_half_day": bool(half_ok),
                "accrued_days": str(accrued.quantize(Decimal("0.01"))),
                "reserved_days": str(net_reserved.quantize(Decimal("0.01"))),
                "used_days": str(net_used.quantize(Decimal("0.01"))),
                "available_days": str(available.quantize(Decimal("0.01"))),
            }
        )
    return {"employee_id": str(emp_id), "balances": balances}


async def list_scoped_leave_requests(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    status_filter: str | None = None,
    search: str = "",
    limit: int = 50,
) -> dict[str, Any]:
    """List scoped leave requests and KPI counts from the exact same policy predicate."""
    auth_e, people_e, time_e, _ = await get_all_tenant_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="time.leave.requests",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=time_e,
        params={
            "status": status_filter or "",
            "search": search.strip().lower(),
            "limit": limit,
        },
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    scope_sql, scope_params = _build_scope_where(actor, alias="e", capability="leave.read")
    clauses: list[str] = ["lr.org_id = %s", scope_sql]
    params: list[Any] = [actor.org_id, *scope_params]

    if status_filter:
        clauses.append("lr.status = %s")
        params.append(status_filter)
    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append(
            "(e.full_name ILIKE %s OR e.employee_number ILIKE %s OR lr.leave_type ILIKE %s)"
        )
        params.extend([like, like, like])

    where_sql = " AND ".join(clauses)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT lr.status, COUNT(*), COALESCE(SUM(lr.requested_days), 0)
            FROM time_leave_request lr
            JOIN people_employee e ON e.org_id = lr.org_id AND e.id = lr.employee_id
            WHERE {where_sql}
            GROUP BY lr.status
            """,
            params,
        )
        stat_rows = await cur.fetchall()

        await cur.execute(
            f"""
            SELECT
                lr.id, lr.employee_id, e.full_name, e.employee_number,
                e.membership_id, e.primary_team_id, lr.leave_type,
                lr.start_date, lr.end_date, lr.portion, lr.requested_days,
                lr.reason, lr.status, lr.decision_note, lr.version, lr.created_at
            FROM time_leave_request lr
            JOIN people_employee e ON e.org_id = lr.org_id AND e.id = lr.employee_id
            WHERE {where_sql}
            ORDER BY lr.created_at DESC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    by_status: dict[str, int] = {}
    total_days = Decimal("0.00")
    for st, cnt, days_sum in stat_rows:
        by_status[str(st)] = int(cnt)
        if st in {"pending", "approved"}:
            total_days += Decimal(days_sum)
    total = sum(by_status.values())

    items: list[dict[str, Any]] = []
    for r in rows:
        subj_mem = r[4]
        is_self = subj_mem == actor.membership_id if subj_mem else False
        teams = frozenset([r[5]]) if r[5] else frozenset()
        can_review = authorize_action(
            actor,
            "leave.review",
            subject_membership_id=subj_mem,
            subject_team_ids=teams,
            is_approval=True,
        )
        redact_reason = (
            not is_self
            and not can_review
            and actor.capabilities.get("leave.read") == "assigned_juniors"
        )
        items.append(
            {
                "id": str(r[0]),
                "employee_id": str(r[1]),
                "employee_name": r[2],
                "employee_number": r[3],
                "is_self": is_self,
                "leave_type": r[6],
                "start_date": r[7].isoformat(),
                "end_date": r[8].isoformat(),
                "portion": r[9],
                "requested_days": str(r[10]),
                "reason": "[Reason omitted for scope]" if redact_reason else r[11],
                "status": r[12],
                "decision_note": r[13],
                "version": int(r[14]),
                "created_at": r[15].isoformat(),
                "can_review": bool(can_review and r[12] == "pending"),
                "can_cancel": bool(
                    (is_self or actor.capabilities.get("leave.review") == "org")
                    and r[12] in {"pending", "approved"}
                ),
            }
        )

    result = {
        "items": items,
        "next_cursor": None,
        "counts": {
            "total": total,
            "pending": by_status.get("pending", 0),
            "approved": by_status.get("approved", 0),
            "rejected": by_status.get("rejected", 0),
            "cancelled": by_status.get("cancelled", 0),
            "total_active_days": str(total_days.quantize(Decimal("0.01"))),
        },
    }
    scoped_read_cache.set(cache_key, result)
    return result
