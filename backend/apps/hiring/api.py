"""Async HTTP handlers for Hiring (jobs, applications, stages, interviews, onboarding)."""

from __future__ import annotations

import uuid

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.hiring.projections import (
    download_candidate_resume,
    get_scoped_application,
    get_scoped_job_opening,
    list_scoped_applications,
    list_scoped_interviews,
    list_scoped_job_openings,
)
from apps.hiring.schemas import (
    ConvertCandidateRequest,
    CreateCandidateApplicationRequest,
    CreateInterviewRequest,
    CreateJobOpeningRequest,
    InterviewFeedbackRequest,
    MoveStageRequest,
    TransitionJobOpeningRequest,
    UpdateInterviewRequest,
    UpdateJobOpeningRequest,
)
from apps.hiring.services import (
    convert_application_to_onboarding_draft,
    create_candidate_application,
    create_job_opening,
    move_application_stage,
    schedule_interview,
    submit_interview_feedback,
    transition_job_opening,
    update_interview,
    update_job_opening,
)
from apps.identity.api import authenticate_request
from apps.people.api import (
    _domain_err,
    _parse_if_match,
    _require_idempotency_key,
)
from apps.people.services import DomainError
from apps.platform.db import acquire_connection
from apps.platform.http import error_response, get_request_id, parse_json_body, parse_uuid_param
from apps.tenancy.policies import load_effective_actor_context


async def job_openings_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create job openings in org_id."""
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
                    data = await list_scoped_job_openings(
                        conn, actor=actor, status_filter=request.GET.get("status")
                    )
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    parsed, perr = parse_json_body(request, CreateJobOpeningRequest)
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
                res = await create_job_opening(
                    conn,
                    actor=actor,
                    code=parsed.code,
                    title=parsed.title,
                    department_id=parsed.department_id,
                    department_name=parsed.department_name,
                    team_id=parsed.team_id,
                    work_model=parsed.work_model,
                    employment_type=parsed.employment_type,
                    location=parsed.location,
                    headcount=parsed.headcount,
                    salary_min=parsed.salary_min,
                    salary_max=parsed.salary_max,
                    currency=parsed.currency,
                    description=parsed.description,
                    open_immediately=parsed.open_immediately,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def job_opening_detail_view(
    request: HttpRequest, org_id: uuid.UUID, job_id: str
) -> HttpResponse:
    """Get or PATCH a job opening."""
    if request.method not in {"GET", "PATCH"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    jid, jerr = parse_uuid_param(request, job_id, "job_id")
    if jerr is not None or jid is None:
        return jerr  # type: ignore[return-value]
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
                    data = await get_scoped_job_opening(conn, actor=actor, job_id=jid)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, UpdateJobOpeningRequest)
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
                res = await update_job_opening(
                    conn,
                    actor=actor,
                    job_id=jid,
                    expected_version=expected_ver,
                    updates=parsed.model_dump(exclude_unset=True),
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def job_opening_transition_view(
    request: HttpRequest, org_id: uuid.UUID, job_id: str
) -> HttpResponse:
    """Transition job opening status (open/pause/close/reopen)."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    jid, jerr = parse_uuid_param(request, job_id, "job_id")
    if jerr is not None or jid is None:
        return jerr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, TransitionJobOpeningRequest)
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
                res = await transition_job_opening(
                    conn,
                    actor=actor,
                    job_id=jid,
                    expected_version=expected_ver,
                    action=parsed.action,
                    reason=parsed.reason,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def applications_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped applications or create candidate + application."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        job_raw = request.GET.get("job_opening_id")
        job_uuid: uuid.UUID | None = None
        if job_raw:
            job_uuid, jerr = parse_uuid_param(request, job_raw, "job_opening_id")
            if jerr is not None:
                return jerr  # type: ignore[return-value]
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
                    data = await list_scoped_applications(
                        conn,
                        actor=actor,
                        job_opening_id=job_uuid,
                        stage_filter=request.GET.get("stage"),
                        search=request.GET.get("q", ""),
                    )
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    parsed, perr = parse_json_body(request, CreateCandidateApplicationRequest)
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
                res = await create_candidate_application(
                    conn,
                    actor=actor,
                    job_opening_id=parsed.job_opening_id,
                    full_name=parsed.full_name,
                    email=str(parsed.email),
                    phone=parsed.phone,
                    location=parsed.location,
                    source=parsed.source,
                    resume_file_id=parsed.resume_file_id,
                    notes=parsed.notes,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def application_detail_view(
    request: HttpRequest, org_id: uuid.UUID, application_id: str
) -> HttpResponse:
    """Return scoped application detail with stage history & interviews."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    aid, aerr = parse_uuid_param(request, application_id, "application_id")
    if aerr is not None or aid is None:
        return aerr  # type: ignore[return-value]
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
                data = await get_scoped_application(conn, actor=actor, application_id=aid)
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(data)


async def application_stage_view(
    request: HttpRequest, org_id: uuid.UUID, application_id: str
) -> HttpResponse:
    """Transition application stage with optimistic If-Match."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    aid, aerr = parse_uuid_param(request, application_id, "application_id")
    if aerr is not None or aid is None:
        return aerr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, MoveStageRequest)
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
                res = await move_application_stage(
                    conn,
                    actor=actor,
                    application_id=aid,
                    expected_version=expected_ver,
                    to_stage=parsed.to_stage,
                    reason=parsed.reason,
                    offered_salary=parsed.offered_salary,
                    offered_currency=parsed.offered_currency,
                    offer_job_title=parsed.offer_job_title,
                    offer_department_id=parsed.offer_department_id,
                    offer_team_id=parsed.offer_team_id,
                    offer_work_model=parsed.offer_work_model,
                    offer_employment_type=parsed.offer_employment_type,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def application_convert_view(
    request: HttpRequest, org_id: uuid.UUID, application_id: str
) -> HttpResponse:
    """Idempotently convert a hired application into one onboarding draft."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    aid, aerr = parse_uuid_param(request, application_id, "application_id")
    if aerr is not None or aid is None:
        return aerr  # type: ignore[return-value]
    idem_key, ierr = _require_idempotency_key(request)
    if ierr is not None or idem_key is None:
        return ierr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, ConvertCandidateRequest)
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
                status_code, body = await convert_application_to_onboarding_draft(
                    conn,
                    actor=actor,
                    application_id=aid,
                    mode=parsed.mode,
                    template_version_id=parsed.template_version_id,
                    idempotency_key=idem_key,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(body, status=status_code)


async def interviews_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped interviews or schedule a new interview."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        app_raw = request.GET.get("application_id")
        app_uuid: uuid.UUID | None = None
        if app_raw:
            app_uuid, aerr = parse_uuid_param(request, app_raw, "application_id")
            if aerr is not None:
                return aerr  # type: ignore[return-value]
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
                    data = await list_scoped_interviews(conn, actor=actor, application_id=app_uuid)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse(data)

    parsed, perr = parse_json_body(request, CreateInterviewRequest)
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
                res = await schedule_interview(
                    conn,
                    actor=actor,
                    application_id=parsed.application_id,
                    title=parsed.title,
                    interview_kind=parsed.interview_kind,
                    starts_at=parsed.starts_at,
                    ends_at=parsed.ends_at,
                    timezone=parsed.timezone,
                    location=parsed.location,
                    meeting_link=parsed.meeting_link,
                    notes=parsed.notes,
                    participants=[p.model_dump() for p in parsed.participants],
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def interview_detail_view(
    request: HttpRequest, org_id: uuid.UUID, interview_id: str
) -> HttpResponse:
    """Update a scheduled interview with optimistic If-Match."""
    if request.method != "PATCH":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    iid, ierr = parse_uuid_param(request, interview_id, "interview_id")
    if ierr is not None or iid is None:
        return ierr  # type: ignore[return-value]
    expected_ver, verr = _parse_if_match(request)
    if verr is not None or expected_ver is None:
        return verr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, UpdateInterviewRequest)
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
                res = await update_interview(
                    conn,
                    actor=actor,
                    interview_id=iid,
                    expected_version=expected_ver,
                    updates=parsed.model_dump(exclude_unset=True),
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def interview_feedback_view(
    request: HttpRequest, org_id: uuid.UUID, interview_id: str
) -> HttpResponse:
    """Participant RSVP response or interview feedback submission."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    iid, ierr = parse_uuid_param(request, interview_id, "interview_id")
    if ierr is not None or iid is None:
        return ierr  # type: ignore[return-value]
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]
    parsed, perr = parse_json_body(request, InterviewFeedbackRequest)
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
                res = await submit_interview_feedback(
                    conn,
                    actor=actor,
                    interview_id=iid,
                    response_status=parsed.response_status,
                    feedback=parsed.feedback,
                    rating=parsed.rating,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res)


async def candidate_resume_download_view(
    request: HttpRequest, org_id: uuid.UUID, candidate_id: str
) -> HttpResponse:
    """Download scanned candidate resume bytes (recruitment.read only)."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    cid, cerr = parse_uuid_param(request, candidate_id, "candidate_id")
    if cerr is not None or cid is None:
        return cerr  # type: ignore[return-value]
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
                data, fname, ctype = await download_candidate_resume(
                    conn, actor=actor, candidate_id=cid
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    resp = HttpResponse(data, content_type=ctype or "application/octet-stream")
    resp["Content-Disposition"] = f'attachment; filename="{fname}"'
    resp["Cache-Control"] = "no-store"
    return resp
