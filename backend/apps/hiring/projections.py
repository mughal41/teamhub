"""Scoped read projections, field redaction, and epoch-cached hiring queries."""

from __future__ import annotations

import uuid
from typing import Any

from psycopg import AsyncConnection

from apps.people.services import DomainError
from apps.platform.cache import build_cache_key, get_phase4_epochs, scoped_read_cache
from apps.platform.storage import get_private_object
from apps.tenancy.policies import ActorContext, authorize_action


async def _is_any_interviewer(conn: AsyncConnection, *, actor: ActorContext) -> bool:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT 1 FROM hiring_interview_participant
            WHERE org_id = %s AND membership_id = %s
            LIMIT 1
            """,
            (actor.org_id, actor.membership_id),
        )
        return await cur.fetchone() is not None


async def list_scoped_job_openings(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    status_filter: str | None = None,
    limit: int = 50,
) -> dict[str, Any]:
    """List job openings with counts (requires recruitment.read)."""
    if not authorize_action(actor, "recruitment.read"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )
    auth_e, people_e, hiring_e, _ = await get_phase4_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="hiring.jobs.list",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=hiring_e,
        params={"status": status_filter or "", "limit": limit},
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    clauses = ["j.org_id = %s"]
    params: list[Any] = [actor.org_id]
    if status_filter:
        clauses.append("j.status = %s")
        params.append(status_filter)
    where_sql = " AND ".join(clauses)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                j.id, j.code, j.title, j.department_id, j.department_name, j.team_id,
                j.work_model, j.employment_type, j.location, j.headcount,
                j.salary_min, j.salary_max, j.currency, j.status, j.description,
                j.opened_at, j.closed_at, j.version, j.created_at,
                (
                    SELECT COUNT(*) FROM hiring_application a
                    WHERE a.org_id = j.org_id AND a.job_opening_id = j.id
                ) AS applicant_count,
                (
                    SELECT COUNT(*) FROM hiring_application a
                    WHERE a.org_id = j.org_id AND a.job_opening_id = j.id AND a.stage = 'hired'
                ) AS hired_count
            FROM hiring_job_opening j
            WHERE {where_sql}
            ORDER BY j.created_at DESC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    items = [
        {
            "id": str(r[0]),
            "code": r[1],
            "title": r[2],
            "department_id": str(r[3]) if r[3] else None,
            "department_name": r[4],
            "team_id": str(r[5]) if r[5] else None,
            "work_model": r[6],
            "employment_type": r[7],
            "location": r[8],
            "headcount": int(r[9]),
            "salary_min": f"{r[10]:.2f}" if r[10] is not None else None,
            "salary_max": f"{r[11]:.2f}" if r[11] is not None else None,
            "currency": r[12],
            "status": r[13],
            "description": r[14],
            "opened_at": r[15].isoformat() if r[15] else None,
            "closed_at": r[16].isoformat() if r[16] else None,
            "version": int(r[17]),
            "created_at": r[18].isoformat(),
            "applicant_count": int(r[19]),
            "hired_count": int(r[20]),
        }
        for r in rows
    ]
    res = {"items": items, "next_cursor": None}
    scoped_read_cache.set(cache_key, res)
    return res


async def get_scoped_job_opening(
    conn: AsyncConnection, *, actor: ActorContext, job_id: uuid.UUID
) -> dict[str, Any]:
    """Return single job opening detail."""
    if not authorize_action(actor, "recruitment.read"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                j.id, j.code, j.title, j.department_id, j.department_name, j.team_id,
                j.work_model, j.employment_type, j.location, j.headcount,
                j.salary_min, j.salary_max, j.currency, j.status, j.description,
                j.opened_at, j.closed_at, j.version, j.created_at
            FROM hiring_job_opening j
            WHERE j.org_id = %s AND j.id = %s
            """,
            (actor.org_id, job_id),
        )
        r = await cur.fetchone()
    if r is None:
        raise DomainError(status=404, code="not_found", message="Job opening not found.")
    return {
        "id": str(r[0]),
        "code": r[1],
        "title": r[2],
        "department_id": str(r[3]) if r[3] else None,
        "department_name": r[4],
        "team_id": str(r[5]) if r[5] else None,
        "work_model": r[6],
        "employment_type": r[7],
        "location": r[8],
        "headcount": int(r[9]),
        "salary_min": f"{r[10]:.2f}" if r[10] is not None else None,
        "salary_max": f"{r[11]:.2f}" if r[11] is not None else None,
        "currency": r[12],
        "status": r[13],
        "description": r[14],
        "opened_at": r[15].isoformat() if r[15] else None,
        "closed_at": r[16].isoformat() if r[16] else None,
        "version": int(r[17]),
        "created_at": r[18].isoformat(),
    }


async def list_scoped_applications(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    job_opening_id: uuid.UUID | None = None,
    stage_filter: str | None = None,
    search: str = "",
    limit: int = 50,
) -> dict[str, Any]:
    """List applications + shared scoped summary metrics."""
    has_org_read = authorize_action(actor, "recruitment.read")
    if not has_org_read and not await _is_any_interviewer(conn, actor=actor):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )

    auth_e, people_e, hiring_e, _ = await get_phase4_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="hiring.applications.list",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_e,
        people_epoch=people_e,
        domain_epoch=hiring_e,
        params={
            "job": str(job_opening_id) if job_opening_id else "",
            "stage": stage_filter or "",
            "search": search.strip().lower(),
            "limit": limit,
            "org_read": has_org_read,
        },
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    clauses = ["a.org_id = %s"]
    params: list[Any] = [actor.org_id]
    if not has_org_read:
        clauses.append(
            """
            EXISTS (
                SELECT 1
                FROM hiring_interview hi
                JOIN hiring_interview_participant hp
                  ON hp.org_id = hi.org_id AND hp.interview_id = hi.id
                WHERE hi.org_id = a.org_id
                  AND hi.application_id = a.id
                  AND hp.membership_id = %s
            )
            """
        )
        params.append(actor.membership_id)
    if job_opening_id is not None:
        clauses.append("a.job_opening_id = %s")
        params.append(job_opening_id)
    if stage_filter:
        clauses.append("a.stage = %s")
        params.append(stage_filter)
    if search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(c.full_name ILIKE %s OR c.email ILIKE %s OR j.title ILIKE %s)")
        params.extend([like, like, like])

    where_sql = " AND ".join(clauses)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (
                    WHERE a.stage IN ('screening', 'interview', 'offer')
                ) AS interviewed,
                COUNT(*) FILTER (WHERE a.stage = 'hired') AS hired,
                COUNT(*) FILTER (
                    WHERE a.stage = 'hired' AND a.onboarded_employee_id IS NULL
                ) AS pending_onboarding
            FROM hiring_application a
            JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
            JOIN hiring_job_opening j ON j.org_id = a.org_id AND j.id = a.job_opening_id
            WHERE {where_sql}
            """,
            params,
        )
        krow = await cur.fetchone()

        await cur.execute(
            f"""
            SELECT
                a.id, a.job_opening_id, j.code, j.title, j.department_name,
                a.candidate_id, c.full_name, c.email, c.phone, c.location, c.source,
                c.resume_file_id, c.notes,
                a.stage, a.offered_salary, a.offered_currency, a.offer_job_title,
                a.offer_department_id, a.offer_team_id, a.offer_work_model,
                a.offer_employment_type, a.onboarded_draft_id, a.onboarded_employee_id,
                a.applied_at, a.version
            FROM hiring_application a
            JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
            JOIN hiring_job_opening j ON j.org_id = a.org_id AND j.id = a.job_opening_id
            WHERE {where_sql}
            ORDER BY a.applied_at DESC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    items = []
    for r in rows:
        item: dict[str, Any] = {
            "id": str(r[0]),
            "job_opening_id": str(r[1]),
            "job_code": r[2],
            "job_title": r[3],
            "department_name": r[4],
            "candidate_id": str(r[5]),
            "full_name": r[6],
            "email": r[7],
            "phone": r[8] if has_org_read else "",
            "location": r[9],
            "source": r[10],
            "resume_file_id": str(r[11]) if r[11] and has_org_read else None,
            "notes": r[12] if has_org_read else "",
            "stage": r[13],
            "offered_salary": f"{r[14]:.2f}" if (r[14] is not None and has_org_read) else None,
            "offered_currency": r[15] if has_org_read else None,
            "offer_job_title": r[16],
            "offer_department_id": str(r[17]) if r[17] else None,
            "offer_team_id": str(r[18]) if r[18] else None,
            "offer_work_model": r[19],
            "offer_employment_type": r[20],
            "onboarded_draft_id": str(r[21]) if r[21] and has_org_read else None,
            "onboarded_employee_id": str(r[22]) if r[22] and has_org_read else None,
            "applied_at": r[23].isoformat(),
            "version": int(r[24]),
            "redacted": not has_org_read,
        }
        items.append(item)

    res = {
        "items": items,
        "summary": {
            "total": int(krow[0]) if krow else 0,
            "interviewed": int(krow[1]) if krow else 0,
            "hired": int(krow[2]) if krow else 0,
            "pending_onboarding": int(krow[3]) if krow else 0,
        },
        "next_cursor": None,
    }
    scoped_read_cache.set(cache_key, res)
    return res


async def get_scoped_application(
    conn: AsyncConnection, *, actor: ActorContext, application_id: uuid.UUID
) -> dict[str, Any]:
    """Return single application with stage history & scoped interviews."""
    has_org_read = authorize_action(actor, "recruitment.read")
    if not has_org_read and not await _is_any_interviewer(conn, actor=actor):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                a.id, a.job_opening_id, j.code, j.title, j.department_name,
                a.candidate_id, c.full_name, c.email, c.phone, c.location, c.source,
                c.resume_file_id, c.notes,
                a.stage, a.offered_salary, a.offered_currency, a.offer_job_title,
                a.offer_department_id, a.offer_team_id, a.offer_work_model,
                a.offer_employment_type, a.onboarded_draft_id, a.onboarded_employee_id,
                a.applied_at, a.version
            FROM hiring_application a
            JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
            JOIN hiring_job_opening j ON j.org_id = a.org_id AND j.id = a.job_opening_id
            WHERE a.org_id = %s AND a.id = %s
            """,
            (actor.org_id, application_id),
        )
        r = await cur.fetchone()
    if r is None:
        raise DomainError(status=404, code="not_found", message="Application not found.")

    if not has_org_read:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT 1
                FROM hiring_interview hi
                JOIN hiring_interview_participant hp
                  ON hp.org_id = hi.org_id AND hp.interview_id = hi.id
                WHERE hi.org_id = %s AND hi.application_id = %s AND hp.membership_id = %s
                """,
                (actor.org_id, application_id, actor.membership_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(status=404, code="not_found", message="Application not found.")

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                se.id, se.from_stage, se.to_stage, se.actor_membership_id, se.reason, se.created_at
            FROM hiring_stage_event se
            WHERE se.org_id = %s AND se.application_id = %s
            ORDER BY se.created_at ASC
            """,
            (actor.org_id, application_id),
        )
        stage_rows = await cur.fetchall()

    interviews_res = await list_scoped_interviews(
        conn, actor=actor, application_id=application_id
    )
    return {
        "id": str(r[0]),
        "job_opening_id": str(r[1]),
        "job_code": r[2],
        "job_title": r[3],
        "department_name": r[4],
        "candidate_id": str(r[5]),
        "full_name": r[6],
        "email": r[7],
        "phone": r[8] if has_org_read else "",
        "location": r[9],
        "source": r[10],
        "resume_file_id": str(r[11]) if r[11] and has_org_read else None,
        "notes": r[12] if has_org_read else "",
        "stage": r[13],
        "offered_salary": f"{r[14]:.2f}" if (r[14] is not None and has_org_read) else None,
        "offered_currency": r[15] if has_org_read else None,
        "offer_job_title": r[16],
        "offer_department_id": str(r[17]) if r[17] else None,
        "offer_team_id": str(r[18]) if r[18] else None,
        "offer_work_model": r[19],
        "offer_employment_type": r[20],
        "onboarded_draft_id": str(r[21]) if r[21] and has_org_read else None,
        "onboarded_employee_id": str(r[22]) if r[22] and has_org_read else None,
        "applied_at": r[23].isoformat(),
        "version": int(r[24]),
        "redacted": not has_org_read,
        "stage_history": [
            {
                "id": str(sr[0]),
                "from_stage": sr[1],
                "to_stage": sr[2],
                "actor_membership_id": str(sr[3]),
                "reason": sr[4] if has_org_read else "",
                "created_at": sr[5].isoformat(),
            }
            for sr in stage_rows
        ],
        "interviews": interviews_res["items"],
    }


async def list_scoped_interviews(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    application_id: uuid.UUID | None = None,
    limit: int = 50,
) -> dict[str, Any]:
    """List interviews scoped to recruitment.read (org) or explicit participant assignment."""
    has_org_read = authorize_action(actor, "recruitment.read")
    if not has_org_read and not await _is_any_interviewer(conn, actor=actor):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )

    clauses = ["i.org_id = %s"]
    params: list[Any] = [actor.org_id]
    if not has_org_read:
        clauses.append(
            """
            EXISTS (
                SELECT 1 FROM hiring_interview_participant hp
                WHERE hp.org_id = i.org_id
                  AND hp.interview_id = i.id
                  AND hp.membership_id = %s
            )
            """
        )
        params.append(actor.membership_id)
    if application_id is not None:
        clauses.append("i.application_id = %s")
        params.append(application_id)
    where_sql = " AND ".join(clauses)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                i.id, i.application_id, c.full_name, j.title, i.title,
                i.interview_kind, i.starts_at, i.ends_at, i.timezone,
                i.location, i.meeting_link, i.status, i.notes, i.version
            FROM hiring_interview i
            JOIN hiring_application a ON a.org_id = i.org_id AND a.id = i.application_id
            JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
            JOIN hiring_job_opening j ON j.org_id = a.org_id AND j.id = a.job_opening_id
            WHERE {where_sql}
            ORDER BY i.starts_at ASC
            LIMIT %s
            """,
            [*params, limit],
        )
        rows = await cur.fetchall()

    int_ids = [r[0] for r in rows]
    parts_by_int: dict[uuid.UUID, list[dict[str, Any]]] = {iid: [] for iid in int_ids}
    if int_ids:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT
                    hp.interview_id, hp.membership_id, u.full_name, hp.role,
                    hp.response_status, hp.feedback, hp.rating
                FROM hiring_interview_participant hp
                JOIN tenancy_membership m ON m.org_id = hp.org_id AND m.id = hp.membership_id
                JOIN identity_user u ON u.id = m.user_id
                WHERE hp.org_id = %s AND hp.interview_id = ANY(%s)
                ORDER BY hp.created_at ASC
                """,
                (actor.org_id, int_ids),
            )
            for pr in await cur.fetchall():
                is_self_p = pr[1] == actor.membership_id
                parts_by_int.setdefault(pr[0], []).append(
                    {
                        "membership_id": str(pr[1]),
                        "full_name": pr[2],
                        "role": pr[3],
                        "response_status": pr[4],
                        "feedback": pr[5] if (has_org_read or is_self_p) else "",
                        "rating": pr[6] if (has_org_read or is_self_p) else None,
                    }
                )

    items = [
        {
            "id": str(r[0]),
            "application_id": str(r[1]),
            "candidate_name": r[2],
            "job_title": r[3],
            "title": r[4],
            "interview_kind": r[5],
            "starts_at": r[6].isoformat(),
            "ends_at": r[7].isoformat(),
            "timezone": r[8],
            "location": r[9],
            "meeting_link": r[10],
            "status": r[11],
            "notes": r[12] if has_org_read else "",
            "version": int(r[13]),
            "participants": parts_by_int.get(r[0], []),
        }
        for r in rows
    ]
    return {"items": items, "next_cursor": None}


async def download_candidate_resume(
    conn: AsyncConnection, *, actor: ActorContext, candidate_id: uuid.UUID
) -> tuple[bytes, str, str]:
    """Authorize and read candidate resume bytes from private storage."""
    if not authorize_action(actor, "recruitment.read"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.read capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT f.object_key, f.scan_status, f.original_filename, f.content_type
            FROM hiring_candidate c
            JOIN people_file_object f
              ON f.org_id = c.org_id AND f.id = c.resume_file_id
            WHERE c.org_id = %s AND c.id = %s
            """,
            (actor.org_id, candidate_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Candidate resume not found.")
    if row[1] != "clean":
        raise DomainError(
            status=409,
            code="document_quarantined",
            message="Candidate resume has not passed virus scanning.",
        )
    data = await get_private_object(object_key=row[0])
    return data, row[2], row[3]
