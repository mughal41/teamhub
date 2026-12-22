"""Transactional services for performance review cycles, assignments, answers, and publish."""

from __future__ import annotations

import json
import uuid
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from psycopg import AsyncConnection

from apps.people.services import DomainError
from apps.platform.audit import record_audit_event
from apps.platform.cache import bump_reviews_epoch
from apps.platform.db import set_tenant_context
from apps.platform.outbox import enqueue_outbox_event
from apps.tenancy.policies import (
    ActorContext,
    authorize_action,
    load_effective_actor_context,
)

_QUANT_2 = Decimal("0.01")


def _rating_label_for(score: Decimal) -> str:
    if score >= Decimal("90"):
        return "Exceeds Expectations"
    if score >= Decimal("80"):
        return "Meets All Expectations"
    if score >= Decimal("70"):
        return "Fully Achieving"
    return "Needs Focus"


async def _employee_in_actor_scope(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    employee_id: uuid.UUID,
    capability: str,
) -> tuple[uuid.UUID, uuid.UUID | None, uuid.UUID | None, str]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, membership_id, primary_team_id, full_name
            FROM people_employee
            WHERE org_id = %s AND id = %s
            """,
            (actor.org_id, employee_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Employee not found.")

    scope = actor.capabilities.get(capability, "none")
    if scope == "org":
        return row[0], row[1], row[2], row[3]
    if scope == "self":
        if row[1] == actor.membership_id:
            return row[0], row[1], row[2], row[3]
        raise DomainError(status=404, code="not_found", message="Employee not found.")
    if scope == "assigned_juniors":
        if row[1] in actor.junior_membership_ids:
            return row[0], row[1], row[2], row[3]
        raise DomainError(status=404, code="not_found", message="Employee not found.")
    if scope == "team":
        if row[2] in actor.team_ids:
            return row[0], row[1], row[2], row[3]
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT 1 FROM tenancy_team_assignment
                WHERE org_id = %s AND membership_id = %s AND team_id = ANY(%s)
                  AND effective_from <= CURRENT_DATE
                  AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
                """,
                (actor.org_id, row[1], list(actor.team_ids)),
            )
            if row[1] is not None and await cur.fetchone() is not None:
                return row[0], row[1], row[2], row[3]
        raise DomainError(status=404, code="not_found", message="Employee not found.")
    raise DomainError(status=403, code="forbidden", message=f"Missing {capability} capability.")


async def create_review_cycle(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    name: str,
    period_kind: str,
    period_label: str,
    starts_on: Any,
    ends_on: Any,
    activate_immediately: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Create a performance review cycle."""
    if not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.cycle.manage capability."
        )
    if ends_on < starts_on:
        raise DomainError(
            status=422,
            code="invalid_dates",
            message="ends_on must be on or after starts_on.",
            field_errors={"ends_on": "Must be >= starts_on."},
        )
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT 1 FROM reviews_cycle WHERE org_id = %s AND name = %s",
            (actor.org_id, name.strip()),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="duplicate_cycle",
                message="A review cycle with that name already exists.",
            )

    cycle_id = uuid.uuid4()
    status_val = "active" if activate_immediately else "draft"
    await conn.execute(
        """
        INSERT INTO reviews_cycle (
            id, org_id, name, period_kind, period_label, starts_on, ends_on,
            status, created_by_membership_id, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 1, now(), now())
        """,
        (
            cycle_id,
            actor.org_id,
            name.strip(),
            period_kind,
            period_label.strip(),
            starts_on,
            ends_on,
            status_val,
            actor.membership_id,
        ),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.cycle.manage",
        action="review_cycle.created",
        resource_type="review_cycle",
        resource_id=str(cycle_id),
        correlation_id=correlation_id,
        safe_changes={"period_kind": period_kind, "status": status_val},
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {
        "id": str(cycle_id),
        "name": name.strip(),
        "period_kind": period_kind,
        "period_label": period_label.strip(),
        "starts_on": starts_on.isoformat(),
        "ends_on": ends_on.isoformat(),
        "status": status_val,
        "version": 1,
    }


async def transition_review_cycle(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    cycle_id: uuid.UUID,
    expected_version: int,
    action: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Activate or close a review cycle enforcing state transitions."""
    if not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.cycle.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, name, status, version
            FROM reviews_cycle
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, cycle_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Review cycle not found.")
    if int(row[3]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[3]}).",
        )

    transitions = {("draft", "activate"): "active", ("active", "close"): "closed"}
    next_status = transitions.get((row[2], action))
    if next_status is None:
        raise DomainError(
            status=409,
            code="invalid_transition",
            message=f"Cannot {action} review cycle from '{row[2]}'.",
        )
    next_ver = int(row[3]) + 1
    await conn.execute(
        """
        UPDATE reviews_cycle
        SET status = %s, version = %s, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_status, next_ver, actor.org_id, cycle_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.cycle.manage",
        action=f"review_cycle.{action}",
        resource_type="review_cycle",
        resource_id=str(cycle_id),
        correlation_id=correlation_id,
        safe_changes={"from": row[2], "to": next_status},
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {"id": str(cycle_id), "name": row[1], "status": next_status, "version": next_ver}


async def assign_reviewer(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    cycle_id: uuid.UUID,
    subject_employee_id: uuid.UUID,
    reviewer_membership_id: uuid.UUID,
    reviewer_stage: str,
    due_on: Any,
    correlation_id: str,
) -> dict[str, Any]:
    """Assign an eligible reviewer to a subject employee while blocking self-review."""
    if not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.cycle.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT status FROM reviews_cycle WHERE org_id = %s AND id = %s",
            (actor.org_id, cycle_id),
        )
        crow = await cur.fetchone()
    if crow is None:
        raise DomainError(status=404, code="not_found", message="Review cycle not found.")
    if crow[0] == "closed":
        raise DomainError(
            status=409, code="cycle_closed", message="Cannot assign reviewers on a closed cycle."
        )

    subj_id, subj_mem_id, _, _ = await _employee_in_actor_scope(
        conn, actor=actor, employee_id=subject_employee_id, capability="performance.cycle.manage"
    )
    if subj_mem_id is not None and subj_mem_id == reviewer_membership_id:
        raise DomainError(
            status=403,
            code="self_review_forbidden",
            message="An employee cannot be assigned to review themselves.",
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT user_id, status FROM tenancy_membership
            WHERE org_id = %s AND id = %s
            """,
            (actor.org_id, reviewer_membership_id),
        )
        rrow = await cur.fetchone()
    if rrow is None or rrow[1] != "active":
        raise DomainError(
            status=422,
            code="invalid_reviewer",
            message="Reviewer membership is not active in this organization.",
        )
    reviewer_ctx = await load_effective_actor_context(
        conn, org_id=actor.org_id, user_id=rrow[0]
    )
    await set_tenant_context(conn, org_id=actor.org_id, actor_id=actor.user_id)
    if (
        reviewer_ctx is None
        or reviewer_ctx.capabilities.get("performance.review", "none") == "none"
    ):
        raise DomainError(
            status=403,
            code="reviewer_lacks_capability",
            message="Assigned reviewer does not hold performance.review capability.",
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO reviews_record (
                id, org_id, cycle_id, employee_id, status, rating_label,
                public_summary, private_calibration_note, version, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, 'draft', '', '', '', 1, now(), now())
            ON CONFLICT (org_id, cycle_id, employee_id) DO NOTHING
            """,
            (uuid.uuid4(), actor.org_id, cycle_id, subj_id),
        )
        await cur.execute(
            """
            SELECT id FROM reviews_record
            WHERE org_id = %s AND cycle_id = %s AND employee_id = %s
            """,
            (actor.org_id, cycle_id, subj_id),
        )
        rec_row = await cur.fetchone()
    assert rec_row is not None
    review_id = rec_row[0]

    assign_id = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO reviews_assignment (
                id, org_id, cycle_id, subject_employee_id, reviewer_membership_id,
                reviewer_stage, status, due_on, assigned_by_membership_id,
                version, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'assigned', %s, %s, 1, now(), now())
            ON CONFLICT (
                org_id, cycle_id, subject_employee_id, reviewer_membership_id, reviewer_stage
            )
            DO UPDATE SET status = 'assigned',
                          due_on = COALESCE(EXCLUDED.due_on, reviews_assignment.due_on),
                          version = reviews_assignment.version + 1,
                          updated_at = now()
            RETURNING id, version
            """,
            (
                assign_id,
                actor.org_id,
                cycle_id,
                subj_id,
                reviewer_membership_id,
                reviewer_stage,
                due_on,
                actor.membership_id,
            ),
        )
        arow = await cur.fetchone()
    assert arow is not None

    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.cycle.manage",
        action="review_assignment.assigned",
        resource_type="review_assignment",
        resource_id=str(arow[0]),
        correlation_id=correlation_id,
        safe_changes={
            "cycle_id": str(cycle_id),
            "subject_employee_id": str(subj_id),
            "reviewer_stage": reviewer_stage,
        },
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {
        "id": str(arow[0]),
        "review_id": str(review_id),
        "cycle_id": str(cycle_id),
        "subject_employee_id": str(subj_id),
        "reviewer_membership_id": str(reviewer_membership_id),
        "reviewer_stage": reviewer_stage,
        "status": "assigned",
        "version": int(arow[1]),
    }


async def revoke_review_assignment(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    assignment_id: uuid.UUID,
    expected_version: int,
    correlation_id: str,
) -> dict[str, Any]:
    """Revoke a reviewer assignment immediately denying further edits."""
    if not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.cycle.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, status, version
            FROM reviews_assignment
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, assignment_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Review assignment not found.")
    if int(row[2]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[2]}).",
        )
    next_ver = int(row[2]) + 1
    await conn.execute(
        """
        UPDATE reviews_assignment
        SET status = 'revoked', version = %s, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_ver, actor.org_id, assignment_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.cycle.manage",
        action="review_assignment.revoked",
        resource_type="review_assignment",
        resource_id=str(assignment_id),
        correlation_id=correlation_id,
        safe_changes={"from": row[1], "to": "revoked"},
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {"id": str(assignment_id), "status": "revoked", "version": next_ver}


async def upsert_review_answer(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    review_id: uuid.UUID,
    assignment_id: uuid.UUID,
    scores: dict[str, Decimal],
    shared_comment: str,
    private_comment: str,
    is_draft: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Save draft or submit final reviewer scores/feedback."""
    if actor.capabilities.get("performance.review", "none") == "none":
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.review capability."
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                r.id, r.cycle_id, r.employee_id, r.status, c.status,
                e.membership_id,
                a.id, a.reviewer_membership_id, a.reviewer_stage, a.status
            FROM reviews_record r
            JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
            JOIN people_employee e ON e.org_id = r.org_id AND e.id = r.employee_id
            JOIN reviews_assignment a
              ON a.org_id = r.org_id
             AND a.cycle_id = r.cycle_id
             AND a.subject_employee_id = r.employee_id
             AND a.id = %s
            WHERE r.org_id = %s AND r.id = %s
            FOR UPDATE OF r, a
            """,
            (assignment_id, actor.org_id, review_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(
            status=404, code="not_found", message="Review record or assignment not found."
        )
    if row[5] == actor.membership_id:
        raise DomainError(
            status=403,
            code="self_review_forbidden",
            message="You cannot submit feedback for your own review.",
        )
    if row[9] == "revoked":
        raise DomainError(
            status=403,
            code="assignment_revoked",
            message="Your reviewer assignment has been revoked.",
        )
    if row[7] != actor.membership_id and not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403,
            code="not_assigned_reviewer",
            message="You are not the assigned reviewer for this stage.",
        )
    if row[4] != "active":
        raise DomainError(
            status=409,
            code="cycle_not_active",
            message=f"Review cycle is '{row[4]}' and not accepting submissions.",
        )
    if row[3] == "published":
        raise DomainError(
            status=409,
            code="review_already_published",
            message="Published reviews are immutable.",
        )

    scores_payload = {k: str(v) for k, v in scores.items()}
    ans_id = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO reviews_answer (
                id, org_id, review_id, assignment_id, reviewer_stage, author_membership_id,
                scores_json, private_comment, shared_comment, is_draft, submitted_at,
                version, created_at, updated_at
            )
            VALUES (
                %s, %s, %s, %s, %s, %s,
                %s::jsonb, %s, %s, %s, CASE WHEN %s THEN NULL ELSE now() END,
                1, now(), now()
            )
            ON CONFLICT (org_id, review_id, assignment_id)
            DO UPDATE SET scores_json = EXCLUDED.scores_json,
                          private_comment = EXCLUDED.private_comment,
                          shared_comment = EXCLUDED.shared_comment,
                          is_draft = EXCLUDED.is_draft,
                          submitted_at = CASE
                              WHEN EXCLUDED.is_draft THEN reviews_answer.submitted_at
                              ELSE now()
                          END,
                          version = reviews_answer.version + 1,
                          updated_at = now()
            RETURNING id, version
            """,
            (
                ans_id,
                actor.org_id,
                review_id,
                assignment_id,
                row[8],
                actor.membership_id,
                json.dumps(scores_payload),
                private_comment.strip(),
                shared_comment.strip(),
                is_draft,
                is_draft,
            ),
        )
        ans_row = await cur.fetchone()
    assert ans_row is not None

    if not is_draft:
        await conn.execute(
            """
            UPDATE reviews_assignment
            SET status = 'submitted', version = version + 1, updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (actor.org_id, assignment_id),
        )
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT scores_json
                FROM reviews_answer
                WHERE org_id = %s AND review_id = %s AND is_draft = false
                """,
                (actor.org_id, review_id),
            )
            submitted_rows = await cur.fetchall()
        if submitted_rows:
            tw_sum = q_sum = ps_sum = tm_sum = Decimal("0")
            cnt = Decimal(len(submitted_rows))
            for sr in submitted_rows:
                sc = sr[0] if isinstance(sr[0], dict) else json.loads(sr[0] or "{}")
                tw_sum += Decimal(str(sc.get("teamwork", "3")))
                q_sum += Decimal(str(sc.get("quality", "3")))
                ps_sum += Decimal(str(sc.get("problem_solving", "3")))
                tm_sum += Decimal(str(sc.get("time_management", "3")))
            tw_avg = (tw_sum / cnt).quantize(_QUANT_2, rounding=ROUND_HALF_UP)
            q_avg = (q_sum / cnt).quantize(_QUANT_2, rounding=ROUND_HALF_UP)
            ps_avg = (ps_sum / cnt).quantize(_QUANT_2, rounding=ROUND_HALF_UP)
            tm_avg = (tm_sum / cnt).quantize(_QUANT_2, rounding=ROUND_HALF_UP)
            avg_five = (tw_avg + q_avg + ps_avg + tm_avg) / Decimal("4")
            overall = (avg_five * Decimal("20")).quantize(
                _QUANT_2, rounding=ROUND_HALF_UP
            )
            await conn.execute(
                """
                UPDATE reviews_record
                SET status = 'submitted',
                    teamwork_score = %s,
                    quality_score = %s,
                    problem_solving_score = %s,
                    time_management_score = %s,
                    overall_score = %s,
                    rating_label = %s,
                    version = version + 1,
                    updated_at = now()
                WHERE org_id = %s AND id = %s AND status <> 'published'
                """,
                (
                    tw_avg,
                    q_avg,
                    ps_avg,
                    tm_avg,
                    overall,
                    _rating_label_for(overall),
                    actor.org_id,
                    review_id,
                ),
            )

    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.review",
        action="review_answer.draft_saved" if is_draft else "review_answer.submitted",
        resource_type="review_record",
        resource_id=str(review_id),
        correlation_id=correlation_id,
        safe_changes={"assignment_id": str(assignment_id), "is_draft": is_draft},
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {
        "id": str(ans_row[0]),
        "review_id": str(review_id),
        "assignment_id": str(assignment_id),
        "reviewer_stage": row[8],
        "is_draft": is_draft,
        "version": int(ans_row[1]),
    }


async def publish_review_record(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    review_id: uuid.UUID,
    expected_version: int,
    public_summary: str,
    private_calibration_note: str,
    rating_label: str,
    overall_score: Decimal | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Publish a review record selectively exposing public summary to the employee."""
    if not authorize_action(actor, "performance.cycle.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing performance.cycle.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                r.id, r.status, r.overall_score, r.rating_label, r.version,
                e.membership_id, c.status, c.name
            FROM reviews_record r
            JOIN people_employee e ON e.org_id = r.org_id AND e.id = r.employee_id
            JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
            WHERE r.org_id = %s AND r.id = %s
            FOR UPDATE OF r
            """,
            (actor.org_id, review_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Review record not found.")
    if int(row[4]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Version mismatch (expected {expected_version}, got {row[4]}).",
        )
    if row[5] == actor.membership_id:
        raise DomainError(
            status=403,
            code="self_review_forbidden",
            message="You cannot publish your own performance review.",
        )
    if row[1] == "published":
        raise DomainError(
            status=409, code="already_published", message="Review record is already published."
        )
    if row[6] == "draft":
        raise DomainError(
            status=409,
            code="cycle_draft",
            message="Cannot publish review while its cycle is still in draft.",
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT COUNT(*) FROM reviews_answer
            WHERE org_id = %s AND review_id = %s AND is_draft = false
            """,
            (actor.org_id, review_id),
        )
        sub_count = int((await cur.fetchone())[0])  # type: ignore[index]
    if sub_count == 0 and overall_score is None:
        raise DomainError(
            status=409,
            code="no_submitted_feedback",
            message="At least one submitted review evaluation is required before publication.",
        )

    final_score = overall_score if overall_score is not None else (row[2] or Decimal("80.00"))
    final_label = rating_label.strip() or row[3] or _rating_label_for(final_score)
    next_ver = int(row[4]) + 1

    await conn.execute(
        """
        UPDATE reviews_record
        SET status = 'published',
            overall_score = %s,
            rating_label = %s,
            public_summary = %s,
            private_calibration_note = %s,
            published_at = now(),
            published_by_membership_id = %s,
            version = %s,
            updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (
            final_score,
            final_label,
            public_summary.strip(),
            private_calibration_note.strip(),
            actor.membership_id,
            next_ver,
            actor.org_id,
            review_id,
        ),
    )
    if row[5] is not None:
        await enqueue_outbox_event(
            conn,
            org_id=actor.org_id,
            logical_event_id=f"review:{review_id}:published",
            event_type="performance.review_published",
            payload={
                "review_id": str(review_id),
                "recipient_membership_id": str(row[5]),
                "cycle_name": row[7],
                "action_href": "/performance",
            },
        )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=actor.user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="performance.cycle.manage",
        action="review.published",
        resource_type="review_record",
        resource_id=str(review_id),
        correlation_id=correlation_id,
        safe_changes={"overall_score": str(final_score), "rating_label": final_label},
    )
    await bump_reviews_epoch(conn, actor.org_id)
    return {
        "id": str(review_id),
        "status": "published",
        "overall_score": str(final_score),
        "rating_label": final_label,
        "public_summary": public_summary.strip(),
        "version": next_ver,
    }
