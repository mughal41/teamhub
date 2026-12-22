"""Transactional hiring services (openings, stage moves, interviews, idempotent conversion)."""

from __future__ import annotations

import json
import uuid
from decimal import Decimal
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from psycopg import AsyncConnection

from apps.people.services import (
    DomainError,
    _sanitize_draft_payload,
    seed_default_onboarding_template,
)
from apps.platform.audit import record_audit_event
from apps.platform.cache import bump_hiring_epoch, bump_people_epoch
from apps.platform.idempotency import (
    complete_idempotency,
    compute_request_hash,
    reserve_idempotency,
)
from apps.platform.outbox import enqueue_outbox_event
from apps.tenancy.policies import ActorContext, authorize_action

_VALID_JOB_TRANSITIONS: dict[tuple[str, str], str] = {
    ("draft", "open"): "open",
    ("draft", "close"): "closed",
    ("open", "pause"): "paused",
    ("open", "close"): "closed",
    ("paused", "open"): "open",
    ("paused", "close"): "closed",
    ("closed", "reopen"): "open",
}

_VALID_APP_STAGE_TRANSITIONS: dict[str, set[str]] = {
    "applied": {"screening", "interview", "offer", "rejected", "withdrawn"},
    "screening": {"interview", "offer", "rejected", "withdrawn"},
    "interview": {"offer", "hired", "rejected", "withdrawn"},
    "offer": {"hired", "rejected", "withdrawn"},
    "hired": set(),
    "rejected": set(),
    "withdrawn": set(),
}


def _validate_tz(tz_name: str) -> str:
    try:
        ZoneInfo(tz_name)
    except ZoneInfoNotFoundError as exc:
        raise DomainError(
            status=422,
            code="invalid_timezone",
            message=f"Unsupported timezone: {tz_name}",
            field_errors={"timezone": "Unknown IANA timezone."},
        ) from exc
    return tz_name


async def create_job_opening(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    code: str,
    title: str,
    department_id: uuid.UUID | None,
    department_name: str,
    team_id: uuid.UUID | None,
    work_model: str,
    employment_type: str,
    location: str,
    headcount: int,
    salary_min: Decimal | None,
    salary_max: Decimal | None,
    currency: str,
    description: str,
    open_immediately: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Create a job opening in draft or open state."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    if salary_min is not None and salary_max is not None and salary_max < salary_min:
        raise DomainError(
            status=422,
            code="invalid_salary_range",
            message="salary_max must be >= salary_min.",
            field_errors={"salary_max": "Must be >= salary_min."},
        )

    code_norm = code.strip().upper()
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT 1 FROM hiring_job_opening WHERE org_id = %s AND code = %s",
            (actor.org_id, code_norm),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="duplicate_code",
                message=f"Job opening code {code_norm} already exists.",
                field_errors={"code": "Code already exists."},
            )

    resolved_dept_name = department_name.strip()
    if department_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT name FROM tenancy_department WHERE org_id = %s AND id = %s",
                (actor.org_id, department_id),
            )
            drow = await cur.fetchone()
            if drow is None:
                raise DomainError(
                    status=422,
                    code="invalid_department",
                    message="Department not found in organization.",
                    field_errors={"department_id": "Unknown department."},
                )
            if not resolved_dept_name:
                resolved_dept_name = str(drow[0])

    if team_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM tenancy_team WHERE org_id = %s AND id = %s",
                (actor.org_id, team_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_team",
                    message="Team not found in organization.",
                    field_errors={"team_id": "Unknown team."},
                )

    job_id = uuid.uuid4()
    initial_status = "open" if open_immediately else "draft"
    await conn.execute(
        """
        INSERT INTO hiring_job_opening (
            id, org_id, code, title, department_id, department_name, team_id,
            work_model, employment_type, location, headcount, salary_min, salary_max,
            currency, status, description, created_by_membership_id,
            opened_at, closed_at, version, created_at, updated_at
        )
        VALUES (
            %s, %s, %s, %s, %s, %s, %s,
            %s, %s, %s, %s, %s, %s,
            %s, %s, %s, %s,
            CASE WHEN %s = 'open' THEN now() ELSE NULL END, NULL, 1, now(), now()
        )
        """,
        (
            job_id,
            actor.org_id,
            code_norm,
            title.strip(),
            department_id,
            resolved_dept_name,
            team_id,
            work_model,
            employment_type,
            location.strip(),
            headcount,
            salary_min,
            salary_max,
            currency.upper(),
            initial_status,
            description.strip(),
            actor.membership_id,
            initial_status,
        ),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="job_opening.created",
        resource_type="job_opening",
        resource_id=str(job_id),
        correlation_id=correlation_id,
        safe_changes={"code": code_norm, "status": initial_status, "headcount": headcount},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(job_id),
        "code": code_norm,
        "title": title.strip(),
        "department_id": str(department_id) if department_id else None,
        "department_name": resolved_dept_name,
        "team_id": str(team_id) if team_id else None,
        "work_model": work_model,
        "employment_type": employment_type,
        "location": location.strip(),
        "headcount": headcount,
        "salary_min": f"{salary_min:.2f}" if salary_min is not None else None,
        "salary_max": f"{salary_max:.2f}" if salary_max is not None else None,
        "currency": currency.upper(),
        "status": initial_status,
        "description": description.strip(),
        "version": 1,
    }


async def update_job_opening(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    job_id: uuid.UUID,
    expected_version: int,
    updates: dict[str, Any],
    correlation_id: str,
) -> dict[str, Any]:
    """Patch mutable job opening fields with optimistic If-Match version."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                id, code, title, department_id, department_name, team_id,
                work_model, employment_type, location, headcount, salary_min,
                salary_max, currency, status, description, version
            FROM hiring_job_opening
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, job_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Job opening not found.")
    if int(row[15]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[15]}).",
        )
    if row[13] == "closed":
        raise DomainError(
            status=409,
            code="opening_closed",
            message="Closed job openings cannot be edited without reopening.",
        )

    next_min = updates.get("salary_min") if "salary_min" in updates else row[10]
    next_max = updates.get("salary_max") if "salary_max" in updates else row[11]
    if next_min is not None and next_max is not None and next_max < next_min:
        raise DomainError(
            status=422,
            code="invalid_salary_range",
            message="salary_max must be >= salary_min.",
        )

    new_title = updates.get("title") or row[2]
    new_dept_id = updates.get("department_id") if "department_id" in updates else row[3]
    new_dept_name = (
        updates["department_name"] if updates.get("department_name") is not None else row[4]
    )
    new_team_id = updates.get("team_id") if "team_id" in updates else row[5]
    new_wm = updates.get("work_model") or row[6]
    new_et = updates.get("employment_type") or row[7]
    new_loc = updates["location"] if updates.get("location") is not None else row[8]
    new_hc = updates.get("headcount") if updates.get("headcount") is not None else row[9]
    new_desc = updates["description"] if updates.get("description") is not None else row[14]
    next_ver = int(row[15]) + 1

    await conn.execute(
        """
        UPDATE hiring_job_opening
        SET title = %s,
            department_id = %s,
            department_name = %s,
            team_id = %s,
            work_model = %s,
            employment_type = %s,
            location = %s,
            headcount = %s,
            salary_min = %s,
            salary_max = %s,
            description = %s,
            version = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (
            new_title,
            new_dept_id,
            new_dept_name,
            new_team_id,
            new_wm,
            new_et,
            new_loc,
            new_hc,
            next_min,
            next_max,
            new_desc,
            next_ver,
            actor.org_id,
            job_id,
        ),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="job_opening.updated",
        resource_type="job_opening",
        resource_id=str(job_id),
        correlation_id=correlation_id,
        safe_changes={"version": next_ver, "headcount": new_hc},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(job_id),
        "code": row[1],
        "title": new_title,
        "department_id": str(new_dept_id) if new_dept_id else None,
        "department_name": new_dept_name,
        "team_id": str(new_team_id) if new_team_id else None,
        "work_model": new_wm,
        "employment_type": new_et,
        "location": new_loc,
        "headcount": int(new_hc),
        "salary_min": f"{next_min:.2f}" if next_min is not None else None,
        "salary_max": f"{next_max:.2f}" if next_max is not None else None,
        "currency": row[12],
        "status": row[13],
        "description": new_desc,
        "version": next_ver,
    }


async def transition_job_opening(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    job_id: uuid.UUID,
    expected_version: int,
    action: str,
    reason: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Transition job opening status enforcing strict state transitions."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, code, title, status, version
            FROM hiring_job_opening
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, job_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Job opening not found.")
    if int(row[4]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[4]}).",
        )

    current_status = row[3]
    next_status = _VALID_JOB_TRANSITIONS.get((current_status, action))
    if next_status is None:
        raise DomainError(
            status=409,
            code="invalid_transition",
            message=f"Cannot {action} job opening from status '{current_status}'.",
        )
    next_ver = int(row[4]) + 1
    await conn.execute(
        """
        UPDATE hiring_job_opening
        SET status = %s,
            opened_at = CASE WHEN %s = 'open' AND opened_at IS NULL THEN now() ELSE opened_at END,
            closed_at = CASE WHEN %s = 'closed' THEN now() ELSE NULL END,
            version = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_status, next_status, next_status, next_ver, actor.org_id, job_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action=f"job_opening.{action}",
        resource_type="job_opening",
        resource_id=str(job_id),
        correlation_id=correlation_id,
        safe_changes={"from": current_status, "to": next_status, "reason": reason[:160]},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(job_id),
        "code": row[1],
        "title": row[2],
        "status": next_status,
        "version": next_ver,
    }


async def create_candidate_application(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    job_opening_id: uuid.UUID,
    full_name: str,
    email: str,
    phone: str,
    location: str,
    source: str,
    resume_file_id: uuid.UUID | None,
    notes: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Create/link an external candidate and submit an application to an open role."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, title, department_id, team_id, work_model, employment_type, currency, status
            FROM hiring_job_opening
            WHERE org_id = %s AND id = %s
            """,
            (actor.org_id, job_opening_id),
        )
        jrow = await cur.fetchone()
    if jrow is None:
        raise DomainError(status=404, code="not_found", message="Job opening not found.")
    if jrow[7] != "open":
        raise DomainError(
            status=409,
            code="opening_not_open",
            message=f"Job opening is '{jrow[7]}' and not accepting new applications.",
        )

    if resume_file_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM people_file_object WHERE org_id = %s AND id = %s",
                (actor.org_id, resume_file_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_resume_file",
                    message="Resume file not found in organization.",
                )

    norm_email = email.strip().lower()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id FROM hiring_candidate
            WHERE org_id = %s AND lower(email) = %s
            FOR UPDATE
            """,
            (actor.org_id, norm_email),
        )
        crow = await cur.fetchone()
    if crow is not None:
        cand_id = crow[0]
        await conn.execute(
            """
            UPDATE hiring_candidate
            SET full_name = %s,
                phone = COALESCE(NULLIF(%s, ''), phone),
                location = COALESCE(NULLIF(%s, ''), location),
                resume_file_id = COALESCE(%s, resume_file_id),
                notes = CASE WHEN %s <> '' THEN %s ELSE notes END,
                version = version + 1,
                updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (
                full_name.strip(),
                phone.strip(),
                location.strip(),
                resume_file_id,
                notes.strip(),
                notes.strip(),
                actor.org_id,
                cand_id,
            ),
        )
    else:
        cand_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO hiring_candidate (
                id, org_id, full_name, email, phone, location, source,
                resume_file_id, notes, version, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 1, now(), now())
            """,
            (
                cand_id,
                actor.org_id,
                full_name.strip(),
                norm_email,
                phone.strip(),
                location.strip(),
                source.strip() or "Direct",
                resume_file_id,
                notes.strip(),
            ),
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT 1 FROM hiring_application
            WHERE org_id = %s AND job_opening_id = %s AND candidate_id = %s
            """,
            (actor.org_id, job_opening_id, cand_id),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="duplicate_application",
                message="Candidate has already applied to this job opening.",
            )

    app_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO hiring_application (
            id, org_id, job_opening_id, candidate_id, stage,
            offered_currency, offer_job_title, offer_department_id, offer_team_id,
            offer_work_model, offer_employment_type, applied_at, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, 'applied', %s, %s, %s, %s, %s, %s, now(), 1, now(), now())
        """,
        (
            app_id,
            actor.org_id,
            job_opening_id,
            cand_id,
            jrow[6],
            jrow[1],
            jrow[2],
            jrow[3],
            jrow[4],
            jrow[5],
        ),
    )
    await conn.execute(
        """
        INSERT INTO hiring_stage_event (
            id, org_id, application_id, from_stage, to_stage,
            actor_membership_id, reason, created_at
        )
        VALUES (%s, %s, %s, '', 'applied', %s, 'Initial application created', now())
        """,
        (uuid.uuid4(), actor.org_id, app_id, actor.membership_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="application.created",
        resource_type="application",
        resource_id=str(app_id),
        correlation_id=correlation_id,
        safe_changes={"job_opening_id": str(job_opening_id), "stage": "applied"},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(app_id),
        "job_opening_id": str(job_opening_id),
        "candidate_id": str(cand_id),
        "full_name": full_name.strip(),
        "email": norm_email,
        "stage": "applied",
        "version": 1,
    }


async def move_application_stage(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    application_id: uuid.UUID,
    expected_version: int,
    to_stage: str,
    reason: str,
    offered_salary: Decimal | None,
    offered_currency: str | None,
    offer_job_title: str | None,
    offer_department_id: uuid.UUID | None,
    offer_team_id: uuid.UUID | None,
    offer_work_model: str | None,
    offer_employment_type: str | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Transition application stage and append immutable stage history."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                id, stage, offered_salary, offered_currency, offer_job_title,
                offer_department_id, offer_team_id, offer_work_model,
                offer_employment_type, version
            FROM hiring_application
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, application_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Application not found.")
    if int(row[9]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[9]}).",
        )

    from_stage = row[1]
    if to_stage not in _VALID_APP_STAGE_TRANSITIONS.get(from_stage, set()):
        raise DomainError(
            status=409,
            code="invalid_stage_transition",
            message=f"Cannot transition application from '{from_stage}' to '{to_stage}'.",
        )

    next_ver = int(row[9]) + 1
    next_salary = offered_salary if offered_salary is not None else row[2]
    next_curr = (offered_currency or row[3]).upper()
    next_title = offer_job_title if offer_job_title is not None else row[4]
    next_dept = offer_department_id if offer_department_id is not None else row[5]
    next_team = offer_team_id if offer_team_id is not None else row[6]
    next_wm = offer_work_model or row[7]
    next_et = offer_employment_type or row[8]

    await conn.execute(
        """
        UPDATE hiring_application
        SET stage = %s,
            offered_salary = %s,
            offered_currency = %s,
            offer_job_title = %s,
            offer_department_id = %s,
            offer_team_id = %s,
            offer_work_model = %s,
            offer_employment_type = %s,
            version = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (
            to_stage,
            next_salary,
            next_curr,
            next_title,
            next_dept,
            next_team,
            next_wm,
            next_et,
            next_ver,
            actor.org_id,
            application_id,
        ),
    )
    await conn.execute(
        """
        INSERT INTO hiring_stage_event (
            id, org_id, application_id, from_stage, to_stage,
            actor_membership_id, reason, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, now())
        """,
        (
            uuid.uuid4(),
            actor.org_id,
            application_id,
            from_stage,
            to_stage,
            actor.membership_id,
            reason.strip(),
        ),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="application.stage_moved",
        resource_type="application",
        resource_id=str(application_id),
        correlation_id=correlation_id,
        safe_changes={"from_stage": from_stage, "to_stage": to_stage},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(application_id),
        "from_stage": from_stage,
        "stage": to_stage,
        "offered_salary": f"{next_salary:.2f}" if next_salary is not None else None,
        "offered_currency": next_curr,
        "version": next_ver,
    }


async def _verify_org_participants(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    participant_ids: list[uuid.UUID],
) -> None:
    if not participant_ids:
        return
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id FROM tenancy_membership
            WHERE org_id = %s AND status = 'active' AND id = ANY(%s)
            """,
            (org_id, participant_ids),
        )
        found = {r[0] for r in await cur.fetchall()}
    missing = [str(mid) for mid in participant_ids if mid not in found]
    if missing:
        raise DomainError(
            status=422,
            code="invalid_participants",
            message="One or more interview participants do not hold an active org membership.",
            field_errors={"participants": f"Invalid membership IDs: {', '.join(missing)}"},
        )


async def schedule_interview(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    application_id: uuid.UUID,
    title: str,
    interview_kind: str,
    starts_at: Any,
    ends_at: Any,
    timezone: str,
    location: str,
    meeting_link: str,
    notes: str,
    participants: list[dict[str, Any]],
    correlation_id: str,
) -> dict[str, Any]:
    """Schedule an interview for an active application with explicit org participants."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    _validate_tz(timezone)
    if ends_at <= starts_at:
        raise DomainError(
            status=422,
            code="invalid_time_window",
            message="ends_at must be after starts_at.",
            field_errors={"ends_at": "Must be after starts_at."},
        )

    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT stage FROM hiring_application WHERE org_id = %s AND id = %s",
            (actor.org_id, application_id),
        )
        arow = await cur.fetchone()
    if arow is None:
        raise DomainError(status=404, code="not_found", message="Application not found.")
    if arow[0] in {"rejected", "withdrawn"}:
        raise DomainError(
            status=409,
            code="application_inactive",
            message=f"Cannot schedule interview for '{arow[0]}' application.",
        )

    p_ids = list({p["membership_id"] for p in participants})
    await _verify_org_participants(conn, org_id=actor.org_id, participant_ids=p_ids)

    interview_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO hiring_interview (
            id, org_id, application_id, title, interview_kind, starts_at, ends_at,
            timezone, location, meeting_link, status, notes, created_by_membership_id,
            version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'scheduled', %s, %s, 1, now(), now())
        """,
        (
            interview_id,
            actor.org_id,
            application_id,
            title.strip(),
            interview_kind,
            starts_at,
            ends_at,
            timezone,
            location.strip(),
            meeting_link.strip(),
            notes.strip(),
            actor.membership_id,
        ),
    )

    seen_p: set[uuid.UUID] = set()
    for p in participants:
        mid = p["membership_id"]
        if mid in seen_p:
            continue
        seen_p.add(mid)
        await conn.execute(
            """
            INSERT INTO hiring_interview_participant (
                id, org_id, interview_id, membership_id, role, response_status,
                feedback, rating, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, 'pending', '', NULL, now(), now())
            """,
            (uuid.uuid4(), actor.org_id, interview_id, mid, p.get("role", "interviewer")),
        )
        await enqueue_outbox_event(
            conn,
            org_id=actor.org_id,
            logical_event_id=f"interview:{interview_id}:invite:{mid}",
            event_type="interview.scheduled",
            payload={
                "interview_id": str(interview_id),
                "recipient_membership_id": str(mid),
                "title": title.strip(),
                "action_href": "/recruitment",
            },
        )

    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="interview.scheduled",
        resource_type="interview",
        resource_id=str(interview_id),
        correlation_id=correlation_id,
        safe_changes={"application_id": str(application_id), "participants": len(seen_p)},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(interview_id),
        "application_id": str(application_id),
        "title": title.strip(),
        "interview_kind": interview_kind,
        "starts_at": starts_at.isoformat(),
        "ends_at": ends_at.isoformat(),
        "timezone": timezone,
        "location": location.strip(),
        "status": "scheduled",
        "version": 1,
    }


async def update_interview(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    interview_id: uuid.UUID,
    expected_version: int,
    updates: dict[str, Any],
    correlation_id: str,
) -> dict[str, Any]:
    """Update interview timing/location/status/participants with optimistic concurrency."""
    if not authorize_action(actor, "recruitment.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing recruitment.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, application_id, title, starts_at, ends_at, location, meeting_link,
                   status, notes, version
            FROM hiring_interview
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, interview_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Interview not found.")
    if int(row[9]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[9]}).",
        )

    next_starts = updates.get("starts_at") or row[3]
    next_ends = updates.get("ends_at") or row[4]
    if next_ends <= next_starts:
        raise DomainError(
            status=422, code="invalid_time_window", message="ends_at must be after starts_at."
        )

    next_title = updates.get("title") or row[2]
    next_loc = updates["location"] if updates.get("location") is not None else row[5]
    next_link = updates["meeting_link"] if updates.get("meeting_link") is not None else row[6]
    next_status = updates.get("status") or row[7]
    next_notes = updates["notes"] if updates.get("notes") is not None else row[8]
    next_ver = int(row[9]) + 1

    if updates.get("participants") is not None:
        p_ids = list({p["membership_id"] for p in updates["participants"]})
        await _verify_org_participants(conn, org_id=actor.org_id, participant_ids=p_ids)
        await conn.execute(
            "DELETE FROM hiring_interview_participant WHERE org_id = %s AND interview_id = %s",
            (actor.org_id, interview_id),
        )
        seen_p: set[uuid.UUID] = set()
        for p in updates["participants"]:
            mid = p["membership_id"]
            if mid in seen_p:
                continue
            seen_p.add(mid)
            await conn.execute(
                """
                INSERT INTO hiring_interview_participant (
                    id, org_id, interview_id, membership_id, role, response_status,
                    feedback, rating, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, 'pending', '', NULL, now(), now())
                """,
                (uuid.uuid4(), actor.org_id, interview_id, mid, p.get("role", "interviewer")),
            )

    await conn.execute(
        """
        UPDATE hiring_interview
        SET title = %s,
            starts_at = %s,
            ends_at = %s,
            location = %s,
            meeting_link = %s,
            status = %s,
            notes = %s,
            version = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (
            next_title,
            next_starts,
            next_ends,
            next_loc,
            next_link,
            next_status,
            next_notes,
            next_ver,
            actor.org_id,
            interview_id,
        ),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="interview.updated",
        resource_type="interview",
        resource_id=str(interview_id),
        correlation_id=correlation_id,
        safe_changes={"status": next_status, "version": next_ver},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "id": str(interview_id),
        "application_id": str(row[1]),
        "title": next_title,
        "starts_at": next_starts.isoformat(),
        "ends_at": next_ends.isoformat(),
        "location": next_loc,
        "status": next_status,
        "version": next_ver,
    }


async def submit_interview_feedback(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    interview_id: uuid.UUID,
    response_status: str | None,
    feedback: str | None,
    rating: int | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Allow an assigned interview participant to update RSVP or submit feedback."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT p.id, p.response_status, p.feedback, p.rating, i.status
            FROM hiring_interview i
            LEFT JOIN hiring_interview_participant p
              ON p.org_id = i.org_id
             AND p.interview_id = i.id
             AND p.membership_id = %s
            WHERE i.org_id = %s AND i.id = %s
            FOR UPDATE OF i
            """,
            (actor.membership_id, actor.org_id, interview_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Interview not found.")
    if row[0] is None:
        if authorize_action(actor, "recruitment.read"):
            raise DomainError(
                status=403,
                code="not_participant",
                message="Only assigned interview participants can submit feedback.",
            )
        raise DomainError(status=404, code="not_found", message="Interview not found.")
    if row[4] == "cancelled":
        raise DomainError(
            status=409,
            code="interview_cancelled",
            message="Cancelled interviews accept no updates.",
        )

    next_resp = response_status or row[1]
    next_fb = feedback.strip() if feedback is not None else row[2]
    next_rating = rating if rating is not None else row[3]

    await conn.execute(
        """
        UPDATE hiring_interview_participant
        SET response_status = %s,
            feedback = %s,
            rating = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_resp, next_fb, next_rating, actor.org_id, row[0]),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.participant",
        action="interview.feedback_submitted",
        resource_type="interview",
        resource_id=str(interview_id),
        correlation_id=correlation_id,
        safe_changes={"response_status": next_resp, "has_rating": next_rating is not None},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    return {
        "interview_id": str(interview_id),
        "membership_id": str(actor.membership_id),
        "response_status": next_resp,
        "rating": next_rating,
    }


async def convert_application_to_onboarding_draft(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    application_id: uuid.UUID,
    mode: str,
    template_version_id: uuid.UUID | None,
    idempotency_key: str,
    correlation_id: str,
) -> tuple[int, dict[str, Any]]:
    """Idempotently convert a hired application into one linked onboarding draft."""
    if not (
        authorize_action(actor, "recruitment.manage")
        and authorize_action(actor, "employees.onboarding.manage")
    ):
        raise DomainError(
            status=403,
            code="forbidden",
            message="Requires recruitment.manage and employees.onboarding.manage capabilities.",
        )

    req_hash = compute_request_hash(
        {
            "application_id": str(application_id),
            "mode": mode,
            "template_version_id": str(template_version_id) if template_version_id else None,
        }
    )
    idem = await reserve_idempotency(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        command_name="hiring.convert_application",
        idempotency_key=idempotency_key,
        request_hash=req_hash,
    )
    if idem.outcome == "mismatch":
        raise DomainError(
            status=409,
            code="idempotency_conflict",
            message="Idempotency-Key reused with different conversion parameters.",
        )
    if idem.outcome == "in_progress":
        raise DomainError(
            status=409,
            code="idempotency_in_progress",
            message="Conversion is currently in progress.",
        )
    if idem.outcome == "replay" and idem.response_body is not None:
        return int(idem.response_status or 200), idem.response_body

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                a.id, a.stage, a.onboarded_draft_id, a.onboarded_employee_id,
                a.offered_salary, a.offered_currency, a.offer_job_title,
                a.offer_department_id, a.offer_team_id, a.offer_work_model,
                a.offer_employment_type,
                c.id, c.full_name, c.email, c.phone, c.location, c.source
            FROM hiring_application a
            JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
            WHERE a.org_id = %s AND a.id = %s
            FOR UPDATE OF a
            """,
            (actor.org_id, application_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Application not found.")

    if row[1] != "hired":
        raise DomainError(
            status=409,
            code="candidate_not_hired",
            message=f"Application must be in 'hired' stage before onboarding (got '{row[1]}').",
        )

    existing_draft_id = row[2]
    if existing_draft_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, mode, status, payload, version
                FROM people_onboarding_draft
                WHERE org_id = %s AND id = %s
                """,
                (actor.org_id, existing_draft_id),
            )
            drow = await cur.fetchone()
        if drow is not None:
            body = {
                "application_id": str(application_id),
                "candidate_id": str(row[11]),
                "draft_id": str(drow[0]),
                "draft_status": drow[2],
                "onboarded_employee_id": str(row[3]) if row[3] else None,
                "created": False,
                "payload": drow[3] if isinstance(drow[3], dict) else json.loads(drow[3] or "{}"),
            }
            await complete_idempotency(
                conn,
                record_id=idem.record_id,
                response_status=200,
                response_body=body,
            )
            return 200, body

    resolved_tmpl = template_version_id or await seed_default_onboarding_template(
        conn, org_id=actor.org_id
    )
    if template_version_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM people_onboarding_template_version WHERE org_id = %s AND id = %s",
                (actor.org_id, template_version_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_template",
                    message="Onboarding template not found in organization.",
                )

    draft_id = uuid.uuid4()
    raw_payload: dict[str, Any] = {
        "full_name": row[12],
        "work_email": row[13],
        "personal_email": row[13],
        "phone": row[14],
        "location": row[15],
        "job_title": row[6],
        "department_id": str(row[7]) if row[7] else None,
        "primary_team_id": str(row[8]) if row[8] else None,
        "work_model": row[9],
        "employment_type": row[10],
        "payroll_currency": row[5],
        "base_salary_amount": f"{row[4]:.2f}" if row[4] is not None else None,
        "source": row[16],
        "source_application_id": str(application_id),
        "source_candidate_id": str(row[11]),
    }
    safe_payload = _sanitize_draft_payload(raw_payload)
    await conn.execute(
        """
        INSERT INTO people_onboarding_draft (
            id, org_id, created_by_membership_id, template_version_id,
            mode, current_step, status, payload, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, 1, 'draft', %s::jsonb, 1, now(), now())
        """,
        (
            draft_id,
            actor.org_id,
            actor.membership_id,
            resolved_tmpl,
            mode,
            json.dumps(safe_payload),
        ),
    )
    await conn.execute(
        """
        UPDATE hiring_application
        SET onboarded_draft_id = %s,
            version = version + 1,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (draft_id, actor.org_id, application_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="recruitment.manage",
        action="application.converted_to_onboarding",
        resource_type="application",
        resource_id=str(application_id),
        correlation_id=correlation_id,
        safe_changes={"draft_id": str(draft_id), "candidate_id": str(row[11])},
    )
    await bump_hiring_epoch(conn, actor.org_id)
    await bump_people_epoch(conn, actor.org_id)
    body = {
        "application_id": str(application_id),
        "candidate_id": str(row[11]),
        "draft_id": str(draft_id),
        "draft_status": "draft",
        "onboarded_employee_id": None,
        "created": True,
        "payload": safe_payload,
    }
    await complete_idempotency(
        conn,
        record_id=idem.record_id,
        response_status=201,
        response_body=body,
    )
    return 201, body
