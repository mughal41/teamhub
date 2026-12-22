"""Scoped read projections, private draft redaction, and epoch-cached review queries."""

from __future__ import annotations

import json
import uuid
from typing import Any

from psycopg import AsyncConnection

from apps.people.projections import _build_scope_where
from apps.people.services import DomainError
from apps.platform.cache import build_cache_key, get_phase4_epochs, scoped_read_cache
from apps.tenancy.policies import ActorContext, authorize_action


async def list_scoped_cycles(
    conn: AsyncConnection, *, actor: ActorContext, limit: int = 50
) -> dict[str, Any]:
    """List review cycles (hiding draft cycles unless actor can manage cycles)."""
    if actor.capabilities.get("performance.read", "none") == "none":
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.read capability."
        )
    can_manage = authorize_action(actor, "performance.cycle.manage")
    auth_e, people_e, _, rev_e = await get_phase4_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="reviews.cycles.list",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=rev_e,
        params={"can_manage": can_manage, "limit": limit},
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    status_clause = "TRUE" if can_manage else "c.status <> 'draft'"
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT c.id, c.name, c.period_kind, c.period_label, c.starts_on,
                   c.ends_on, c.status, c.version, c.created_at
            FROM reviews_cycle c
            WHERE c.org_id = %s AND {status_clause}
            ORDER BY c.starts_on DESC, c.created_at DESC
            LIMIT %s
            """,
            (actor.org_id, limit),
        )
        rows = await cur.fetchall()
    items = [
        {
            "id": str(r[0]),
            "name": r[1],
            "period_kind": r[2],
            "period_label": r[3],
            "starts_on": r[4].isoformat(),
            "ends_on": r[5].isoformat(),
            "status": r[6],
            "version": int(r[7]),
            "created_at": r[8].isoformat(),
        }
        for r in rows
    ]
    res = {"items": items, "next_cursor": None}
    scoped_read_cache.set(cache_key, res)
    return res


async def list_scoped_assignments(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    cycle_id: uuid.UUID | None = None,
    limit: int = 100,
) -> dict[str, Any]:
    """List reviewer assignments scoped to cycle manager or currently active reviewer."""
    has_manage = authorize_action(actor, "performance.cycle.manage")
    has_review = actor.capabilities.get("performance.review", "none") != "none"
    if not (has_manage or has_review):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.review capability."
        )

    clauses = ["a.org_id = %s"]
    params: list[Any] = [actor.org_id]
    if not has_manage:
        clauses.append("a.reviewer_membership_id = %s AND a.status <> 'revoked'")
        params.append(actor.membership_id)
    if cycle_id is not None:
        clauses.append("a.cycle_id = %s")
        params.append(cycle_id)
    where_sql = " AND ".join(clauses)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                a.id, a.cycle_id, c.name, a.subject_employee_id, e.full_name, e.employee_number,
                a.reviewer_membership_id, ru.full_name, a.reviewer_stage, a.status,
                a.due_on, a.version, r.id
            FROM reviews_assignment a
            JOIN reviews_cycle c ON c.org_id = a.org_id AND c.id = a.cycle_id
            JOIN people_employee e ON e.org_id = a.org_id AND e.id = a.subject_employee_id
            JOIN tenancy_membership rm ON rm.org_id = a.org_id AND rm.id = a.reviewer_membership_id
            JOIN identity_user ru ON ru.id = rm.user_id
            LEFT JOIN reviews_record r
              ON r.org_id = a.org_id
             AND r.cycle_id = a.cycle_id
             AND r.employee_id = a.subject_employee_id
            WHERE {where_sql}
            ORDER BY a.created_at DESC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()
    items = [
        {
            "id": str(r[0]),
            "cycle_id": str(r[1]),
            "cycle_name": r[2],
            "subject_employee_id": str(r[3]),
            "subject_name": r[4],
            "subject_employee_number": r[5],
            "reviewer_membership_id": str(r[6]),
            "reviewer_name": r[7],
            "reviewer_stage": r[8],
            "status": r[9],
            "due_on": r[10].isoformat() if r[10] else None,
            "version": int(r[11]),
            "review_id": str(r[12]) if r[12] else None,
        }
        for r in rows
    ]
    return {"items": items, "next_cursor": None}


def _reviews_scope_clause(actor: ActorContext) -> tuple[str, list[Any]]:
    """Combine scope_where with self-published visibility and active reviewer assignments."""
    scope_sql, scope_params = _build_scope_where(
        actor, alias="e", capability="performance.read"
    )
    has_review = actor.capabilities.get("performance.review", "none") != "none"
    can_manage = authorize_action(actor, "performance.cycle.manage")

    visibility_clauses = [scope_sql]
    params: list[Any] = [*scope_params]
    if has_review:
        visibility_clauses.append(
            """
            EXISTS (
                SELECT 1 FROM reviews_assignment ra
                WHERE ra.org_id = r.org_id
                  AND ra.cycle_id = r.cycle_id
                  AND ra.subject_employee_id = r.employee_id
                  AND ra.reviewer_membership_id = %s
                  AND ra.status <> 'revoked'
            )
            """
        )
        params.append(actor.membership_id)
    combined = f"({' OR '.join(visibility_clauses)})"

    # Subject employee must only ever see their own review once status = 'published'
    if not can_manage:
        combined = (
            f"({combined} AND ("
            f"e.membership_id IS DISTINCT FROM %s OR r.status = 'published'"
            f"))"
        )
        params.append(actor.membership_id)
    return combined, params


async def list_scoped_reviews(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    cycle_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    search: str = "",
    limit: int = 50,
) -> dict[str, Any]:
    """List scoped performance reviews and shared summary aggregates."""
    if actor.capabilities.get("performance.read", "none") == "none":
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.read capability."
        )
    can_manage = authorize_action(actor, "performance.cycle.manage")
    has_review = actor.capabilities.get("performance.review", "none") != "none"

    auth_e, people_e, _, rev_e = await get_phase4_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="reviews.records.list",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=rev_e,
        params={
            "cycle_id": str(cycle_id) if cycle_id else "",
            "status": status_filter or "",
            "search": search.strip().lower(),
            "limit": limit,
            "has_review": has_review,
            "can_manage": can_manage,
        },
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    vis_sql, vis_params = _reviews_scope_clause(actor)
    clauses = ["r.org_id = %s", vis_sql]
    params: list[Any] = [actor.org_id, *vis_params]
    if cycle_id is not None:
        clauses.append("r.cycle_id = %s")
        params.append(cycle_id)
    if status_filter:
        clauses.append("r.status = %s")
        params.append(status_filter)
    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append(
            "(e.full_name ILIKE %s OR e.employee_number ILIKE %s OR e.job_title ILIKE %s)"
        )
        params.extend([like, like, like])
    where_sql = " AND ".join(clauses)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE r.status = 'published') AS published_count,
                COUNT(*) FILTER (WHERE r.status <> 'published') AS pending_count,
                ROUND(AVG(r.overall_score), 2) AS avg_score,
                ROUND(AVG(r.teamwork_score), 2) AS tw_avg,
                ROUND(AVG(r.quality_score), 2) AS q_avg,
                ROUND(AVG(r.problem_solving_score), 2) AS ps_avg,
                ROUND(AVG(r.time_management_score), 2) AS tm_avg
            FROM reviews_record r
            JOIN people_employee e ON e.org_id = r.org_id AND e.id = r.employee_id
            JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
            WHERE {where_sql}
            """,
            params,
        )
        srow = await cur.fetchone()

        await cur.execute(
            f"""
            SELECT
                r.id, r.cycle_id, c.name, c.period_kind, c.period_label,
                r.employee_id, e.full_name, e.employee_number, e.job_title,
                COALESCE(d.name, ''), e.membership_id,
                r.status, r.overall_score, r.rating_label,
                r.teamwork_score, r.quality_score, r.problem_solving_score,
                r.time_management_score, r.public_summary, r.private_calibration_note,
                r.published_at, r.version
            FROM reviews_record r
            JOIN people_employee e ON e.org_id = r.org_id AND e.id = r.employee_id
            LEFT JOIN tenancy_department d ON d.org_id = e.org_id AND d.id = e.department_id
            JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
            WHERE {where_sql}
            ORDER BY COALESCE(r.overall_score, 0) DESC, r.updated_at DESC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    items = []
    for r in rows:
        is_self = r[10] == actor.membership_id
        expose_private = bool(can_manage and not is_self)
        items.append(
            {
                "id": str(r[0]),
                "cycle_id": str(r[1]),
                "cycle_name": r[2],
                "period_kind": r[3],
                "period_label": r[4],
                "employee_id": str(r[5]),
                "employee_name": r[6],
                "employee_number": r[7],
                "job_title": r[8],
                "department_name": r[9],
                "is_self": is_self,
                "status": r[11],
                "overall_score": str(r[12]) if r[12] is not None else None,
                "rating_label": r[13],
                "teamwork_score": str(r[14]) if r[14] is not None else None,
                "quality_score": str(r[15]) if r[15] is not None else None,
                "problem_solving_score": str(r[16]) if r[16] is not None else None,
                "time_management_score": str(r[17]) if r[17] is not None else None,
                "public_summary": r[18] if (r[11] == "published" or not is_self) else "",
                "private_calibration_note": r[19] if expose_private else None,
                "published_at": r[20].isoformat() if r[20] else None,
                "version": int(r[21]),
            }
        )

    res = {
        "items": items,
        "summary": {
            "total": int(srow[0]) if srow else 0,
            "published_count": int(srow[1]) if srow else 0,
            "pending_count": int(srow[2]) if srow else 0,
            "avg_score": str(srow[3]) if (srow and srow[3] is not None) else "0",
            "teamwork_avg": str(srow[4]) if (srow and srow[4] is not None) else "0",
            "quality_avg": str(srow[5]) if (srow and srow[5] is not None) else "0",
            "problem_solving_avg": str(srow[6]) if (srow and srow[6] is not None) else "0",
            "time_management_avg": str(srow[7]) if (srow and srow[7] is not None) else "0",
        },
        "next_cursor": None,
    }
    scoped_read_cache.set(cache_key, res)
    return res


async def get_scoped_review_detail(
    conn: AsyncConnection, *, actor: ActorContext, review_id: uuid.UUID
) -> dict[str, Any]:
    """Return a scoped review detail omitting draft/private notes when restricted."""
    if actor.capabilities.get("performance.read", "none") == "none":
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.read capability."
        )
    can_manage = authorize_action(actor, "performance.cycle.manage")
    vis_sql, vis_params = _reviews_scope_clause(actor)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                r.id, r.cycle_id, c.name, c.period_kind, c.period_label, c.status,
                r.employee_id, e.full_name, e.employee_number, e.job_title,
                COALESCE(d.name, ''), e.membership_id,
                r.status, r.overall_score, r.rating_label,
                r.teamwork_score, r.quality_score, r.problem_solving_score,
                r.time_management_score, r.public_summary, r.private_calibration_note,
                r.published_at, r.version
            FROM reviews_record r
            JOIN people_employee e ON e.org_id = r.org_id AND e.id = r.employee_id
            LEFT JOIN tenancy_department d ON d.org_id = e.org_id AND d.id = e.department_id
            JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
            WHERE r.org_id = %s AND r.id = %s AND {vis_sql}
            """,
            [actor.org_id, review_id, *vis_params],
        )
        r = await cur.fetchone()
    if r is None:
        raise DomainError(status=404, code="not_found", message="Review record not found.")

    is_self = r[11] == actor.membership_id
    expose_private = bool(can_manage and not is_self)

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                ans.id, ans.assignment_id, ans.reviewer_stage, ans.author_membership_id,
                u.full_name, ans.scores_json, ans.private_comment, ans.shared_comment,
                ans.is_draft, ans.submitted_at, ans.version
            FROM reviews_answer ans
            JOIN tenancy_membership m
              ON m.org_id = ans.org_id AND m.id = ans.author_membership_id
            JOIN identity_user u ON u.id = m.user_id
            WHERE ans.org_id = %s AND ans.review_id = %s
            ORDER BY ans.created_at ASC
            """,
            (actor.org_id, review_id),
        )
        ans_rows = await cur.fetchall()

    visible_answers: list[dict[str, Any]] = []
    for ar in ans_rows:
        is_author = ar[3] == actor.membership_id
        is_draft = bool(ar[8])
        if is_self and is_draft:
            continue
        if not is_author and not can_manage and is_draft:
            continue
        show_priv = bool((is_author or can_manage) and not is_self)
        visible_answers.append(
            {
                "id": str(ar[0]),
                "assignment_id": str(ar[1]),
                "reviewer_stage": ar[2],
                "author_name": ar[4] if not is_self else "Reviewer",
                "scores": ar[5] if isinstance(ar[5], dict) else json.loads(ar[5] or "{}"),
                "shared_comment": ar[7],
                "private_comment": ar[6] if show_priv else None,
                "is_draft": is_draft,
                "submitted_at": ar[9].isoformat() if ar[9] else None,
                "version": int(ar[10]),
            }
        )

    return {
        "id": str(r[0]),
        "cycle_id": str(r[1]),
        "cycle_name": r[2],
        "period_kind": r[3],
        "period_label": r[4],
        "cycle_status": r[5],
        "employee_id": str(r[6]),
        "employee_name": r[7],
        "employee_number": r[8],
        "job_title": r[9],
        "department_name": r[10],
        "is_self": is_self,
        "status": r[12],
        "overall_score": str(r[13]) if r[13] is not None else None,
        "rating_label": r[14],
        "teamwork_score": str(r[15]) if r[15] is not None else None,
        "quality_score": str(r[16]) if r[16] is not None else None,
        "problem_solving_score": str(r[17]) if r[17] is not None else None,
        "time_management_score": str(r[18]) if r[18] is not None else None,
        "public_summary": r[19],
        "private_calibration_note": r[20] if expose_private else None,
        "published_at": r[21].isoformat() if r[21] else None,
        "version": int(r[22]),
        "answers": visible_answers,
    }
