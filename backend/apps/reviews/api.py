"""Async HTTP handlers for Performance Reviews."""

from __future__ import annotations

import uuid

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.identity.api import authenticate_request
from apps.people.api import _domain_err, _parse_if_match
from apps.people.services import DomainError
from apps.platform.db import acquire_connection
from apps.platform.http import error_response, get_request_id, parse_json_body, parse_uuid_param
from apps.reviews.projections import (
    get_scoped_review_detail,
    list_scoped_assignments,
    list_scoped_cycles,
    list_scoped_reviews,
)
from apps.reviews.schemas import (
    CreateReviewAssignmentRequest,
    CreateReviewCycleRequest,
    PublishReviewRequest,
    TransitionReviewCycleRequest,
    UpsertReviewAnswerRequest,
)
from apps.reviews.services import (
    assign_reviewer,
    create_review_cycle,
    publish_review_record,
    revoke_review_assignment,
    transition_review_cycle,
    upsert_review_answer,
)
from apps.tenancy.policies import load_effective_actor_context


async def cycles_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create performance review cycles."""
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
                try:
                    data = await list_scoped_cycles(conn, actor=actor)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    parsed, perr = parse_json_body(request, CreateReviewCycleRequest)
    if perr is not None or parsed is None:
        return perr  # type: ignore[return-value]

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
                res = await create_review_cycle(
                    conn,
                    actor=actor,
                    name=parsed.name,
                    period_kind=parsed.period_kind,
                    period_label=parsed.period_label,
                    starts_on=parsed.starts_on,
                    ends_on=parsed.ends_on,
                    activate_immediately=parsed.activate_immediately,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def cycle_transition_view(
    request: HttpRequest, org_id: uuid.UUID, cycle_id: str
) -> HttpResponse:
    """Activate or close a performance review cycle."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    cid, cerr = parse_uuid_param(request, cycle_id, "cycle_id")
    if cerr is not None or cid is None:
        return cerr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, TransitionReviewCycleRequest)
    if perr is not None or parsed is None:
        return perr  # type: ignore[return-value]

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
                res = await transition_review_cycle(
                    conn,
                    actor=actor,
                    cycle_id=cid,
                    expected_version=expected_ver,
                    action=parsed.action,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def assignments_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped reviewer assignments or create a new assignment."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        c_raw = request.GET.get("cycle_id")
        c_uuid: uuid.UUID | None = None
        if c_raw:
            c_uuid, cerr = parse_uuid_param(request, c_raw, "cycle_id")
            if cerr is not None:
                return cerr  # type: ignore[return-value]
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
                    data = await list_scoped_assignments(conn, actor=actor, cycle_id=c_uuid)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    parsed, perr = parse_json_body(request, CreateReviewAssignmentRequest)
    if perr is not None or parsed is None:
        return perr  # type: ignore[return-value]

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
                res = await assign_reviewer(
                    conn,
                    actor=actor,
                    cycle_id=parsed.cycle_id,
                    subject_employee_id=parsed.subject_employee_id,
                    reviewer_membership_id=parsed.reviewer_membership_id,
                    reviewer_stage=parsed.reviewer_stage,
                    due_on=parsed.due_on,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def assignment_revoke_view(
    request: HttpRequest, org_id: uuid.UUID, assignment_id: str
) -> HttpResponse:
    """Revoke a reviewer assignment."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    aid, aerr = parse_uuid_param(request, assignment_id, "assignment_id")
    if aerr is not None or aid is None:
        return aerr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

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
                res = await revoke_review_assignment(
                    conn,
                    actor=actor,
                    assignment_id=aid,
                    expected_version=expected_ver,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def reviews_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped performance reviews and shared aggregates."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    c_raw = request.GET.get("cycle_id")
    c_uuid: uuid.UUID | None = None
    if c_raw:
        c_uuid, cerr = parse_uuid_param(request, c_raw, "cycle_id")
        if cerr is not None:
            return cerr  # type: ignore[return-value]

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
                data = await list_scoped_reviews(
                    conn,
                    actor=actor,
                    cycle_id=c_uuid,
                    status_filter=request.GET.get("status"),
                    search=request.GET.get("q", ""),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(data)


async def review_detail_view(
    request: HttpRequest, org_id: uuid.UUID, review_id: str
) -> HttpResponse:
    """Return scoped performance review detail."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    rid, rerr = parse_uuid_param(request, review_id, "review_id")
    if rerr is not None or rid is None:
        return rerr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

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
                data = await get_scoped_review_detail(conn, actor=actor, review_id=rid)
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(data)


async def review_answers_upsert_view(
    request: HttpRequest, org_id: uuid.UUID, review_id: str
) -> HttpResponse:
    """Save draft or submit final reviewer evaluation answers."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    rid, rerr = parse_uuid_param(request, review_id, "review_id")
    if rerr is not None or rid is None:
        return rerr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, UpsertReviewAnswerRequest)
    if perr is not None or parsed is None:
        return perr  # type: ignore[return-value]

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
                res = await upsert_review_answer(
                    conn,
                    actor=actor,
                    review_id=rid,
                    assignment_id=parsed.assignment_id,
                    scores={
                        "teamwork": parsed.scores.teamwork,
                        "quality": parsed.scores.quality,
                        "problem_solving": parsed.scores.problem_solving,
                        "time_management": parsed.scores.time_management,
                    },
                    shared_comment=parsed.shared_comment,
                    private_comment=parsed.private_comment,
                    is_draft=parsed.is_draft,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def review_publish_view(
    request: HttpRequest, org_id: uuid.UUID, review_id: str
) -> HttpResponse:
    """Selectively publish a review record."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    rid, rerr = parse_uuid_param(request, review_id, "review_id")
    if rerr is not None or rid is None:
        return rerr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, PublishReviewRequest)
    if perr is not None or parsed is None:
        return perr  # type: ignore[return-value]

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
                res = await publish_review_record(
                    conn,
                    actor=actor,
                    review_id=rid,
                    expected_version=expected_ver,
                    public_summary=parsed.public_summary,
                    private_calibration_note=parsed.private_calibration_note,
                    rating_label=parsed.rating_label,
                    overall_score=parsed.overall_score,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)
