"""Async HTTP handlers for People directory, profiles, documents, and onboarding."""

from __future__ import annotations

import json
import os
import re
import uuid

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.identity.api import authenticate_request
from apps.people.projections import get_scoped_employee_detail, list_scoped_directory
from apps.people.schemas import (
    AcknowledgePolicyRequest,
    CommitImportBatchRequest,
    CompleteUploadRequest,
    CreateEmploymentAssignmentRequest,
    CreateImportBatchRequest,
    InitiateUploadRequest,
    OnboardingDraftCreateRequest,
    OnboardingDraftPatchRequest,
    OnboardingDraftSubmitRequest,
    ScanCallbackRequest,
    UpdateOwnContactRequest,
)
from apps.people.services import (
    DomainError,
    apply_scan_callback,
    commit_import_batch,
    complete_file_upload,
    create_employment_assignment,
    create_onboarding_draft,
    delete_scoped_document,
    initiate_file_upload,
    issue_document_download,
    list_scoped_documents,
    read_authorized_document_bytes,
    record_policy_acknowledgment,
    seed_default_onboarding_template,
    stage_import_batch,
    store_quarantined_bytes,
    submit_onboarding_draft,
    update_onboarding_draft,
    update_own_contact,
)
from apps.platform.db import acquire_connection, set_tenant_context
from apps.platform.http import error_response, get_request_id, parse_json_body
from apps.tenancy.policies import authorize_action, load_effective_actor_context

UUID_OR_BAD_MSG = "Invalid identifier."


def _domain_err(request: HttpRequest, exc: DomainError) -> HttpResponse:
    return error_response(
        request,
        status=exc.status,
        code=exc.code,
        message=exc.message,
        field_errors=exc.field_errors,
    )


def _parse_if_match(request: HttpRequest) -> tuple[int | None, HttpResponse | None]:
    raw = request.headers.get("If-Match")
    if raw is None:
        return None, error_response(
            request,
            status=412,
            code="precondition_required",
            message="If-Match header is required.",
        )
    cleaned = raw.strip().strip('"')
    if not cleaned.isdigit():
        return None, error_response(
            request,
            status=412,
            code="precondition_failed",
            message="Invalid If-Match version.",
        )
    return int(cleaned), None


def _require_idempotency_key(request: HttpRequest) -> tuple[str | None, HttpResponse | None]:
    key = (request.headers.get("Idempotency-Key") or "").strip()
    if len(key) < 4 or len(key) > 128:
        return None, error_response(
            request,
            status=422,
            code="idempotency_key_required",
            message="Idempotency-Key header (4-128 chars) is required.",
        )
    return key, None


def _parse_uuid_param(val: str | None) -> uuid.UUID | None:
    if not val:
        return None
    try:
        return uuid.UUID(val)
    except ValueError:
        return None


def _client_ip(request: HttpRequest) -> str:
    return (request.META.get("REMOTE_ADDR") or "unknown")[:64]


async def employees_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List scoped employees with policy-matched counts, safe search, and cursor pagination."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    try:
        limit = max(1, min(int(request.GET.get("limit", "25")), 100))
    except ValueError:
        return error_response(
            request, status=422, code="validation_error", message="Invalid pagination limit."
        )

    search = request.GET.get("search", "")
    status_filter = request.GET.get("status") or None
    work_model = request.GET.get("work_model") or None
    cursor = request.GET.get("cursor") or None

    dept_raw = request.GET.get("department_id")
    dept_id = _parse_uuid_param(dept_raw)
    if dept_raw and dept_id is None:
        return error_response(
            request, status=422, code="validation_error", message="Invalid department_id filter."
        )

    team_raw = request.GET.get("team_id")
    team_id = _parse_uuid_param(team_raw)
    if team_raw and team_id is None:
        return error_response(
            request, status=422, code="validation_error", message="Invalid team_id filter."
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if actor.capabilities.get("employees.directory.read", "none") == "none":
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing employees.directory.read capability.",
                )
            payload = await list_scoped_directory(
                conn,
                actor=actor,
                search=search,
                status_filter=status_filter,
                department_id=dept_id,
                team_id=team_id,
                work_model=work_model,
                limit=limit,
                cursor=cursor,
            )

    return JsonResponse(payload, status=200)


async def employee_detail_view(
    request: HttpRequest, org_id: uuid.UUID, employee_id: uuid.UUID
) -> HttpResponse:
    """Return role-projected employee detail if authorized, else 404."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            detail = await get_scoped_employee_detail(conn, actor=actor, employee_id=employee_id)
    if detail is None:
        return error_response(request, status=404, code="not_found", message="Employee not found.")
    return JsonResponse(detail, status=200)


async def my_profile_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return the signed-in user's own employee profile projection inside org_id."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT id FROM people_employee WHERE org_id = %s AND membership_id = %s",
                    (org_id, actor.membership_id),
                )
                row = await cur.fetchone()
            if row is None:
                return error_response(
                    request, status=404, code="not_found", message="Employee profile not linked."
                )
            detail = await get_scoped_employee_detail(conn, actor=actor, employee_id=row[0])

    if detail is None:
        return error_response(
            request, status=403, code="forbidden", message="Missing employees.profile.read."
        )
    return JsonResponse(detail, status=200)


async def my_profile_contact_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Update signed-in user's allowlisted personal contact details with If-Match."""
    if request.method != "PATCH":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    expected_ver, ver_err = _parse_if_match(request)
    if ver_err is not None or expected_ver is None:
        return ver_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, UpdateOwnContactRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    updates = payload.model_dump(exclude_unset=True)
    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await update_own_contact(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    expected_version=expected_ver,
                    updates=updates,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=200)


async def employee_assignments_view(
    request: HttpRequest, org_id: uuid.UUID, employee_id: uuid.UUID
) -> HttpResponse:
    """Create an effective-dated employment/team/supervisor assignment change."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, CreateEmploymentAssignmentRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await create_employment_assignment(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    employee_id=employee_id,
                    employment_type=payload.employment_type,
                    job_title=payload.job_title,
                    department_id=payload.department_id,
                    team_id=payload.team_id,
                    manager_membership_id=payload.manager_membership_id,
                    work_model=payload.work_model,
                    location=payload.location,
                    effective_from=payload.effective_from,
                    effective_to=payload.effective_to,
                    change_reason=payload.change_reason,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=201)


async def policy_acknowledgments_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Persist policy acknowledgment timestamped by actor and sync checklist items."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, AcknowledgePolicyRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await record_policy_acknowledgment(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    target_employee_id=payload.employee_id,
                    policy_code=payload.policy_code,
                    policy_title=payload.policy_title,
                    policy_version=payload.policy_version,
                    ip_address=_client_ip(request),
                    user_agent=request.headers.get("User-Agent", ""),
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    status_code = 200 if res.get("already_acknowledged") else 201
    return JsonResponse(res, status=status_code)


async def files_uploads_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Reserve a private quarantined upload slot with explicit MIME/size checks."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, InitiateUploadRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await initiate_file_upload(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    target_employee_id=payload.employee_id,
                    original_filename=payload.original_filename,
                    content_type=payload.content_type,
                    size_bytes=payload.size_bytes,
                    title=payload.title,
                    category=payload.category,
                    tag=payload.tag,
                    visibility=payload.visibility,
                    expires_on=payload.expires_on,
                    internal_only=payload.internal_only,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=201)


async def file_upload_content_view(
    request: HttpRequest, org_id: uuid.UUID, file_id: uuid.UUID
) -> HttpResponse:
    """Upload raw bytes directly into quarantined storage."""
    if request.method != "PUT":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if len(request.body) > 26_214_400:
        return error_response(
            request, status=422, code="payload_too_large", message="File exceeds 25 MiB limit."
        )

    declared_ct = request.headers.get("Content-Type", "")
    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await store_quarantined_bytes(
                    conn,
                    actor=actor,
                    file_id=file_id,
                    data=request.body,
                    declared_content_type=declared_ct,
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=200)


async def file_upload_complete_view(
    request: HttpRequest, org_id: uuid.UUID, file_id: uuid.UUID
) -> HttpResponse:
    """Finalize quarantined file upload and enqueue malware scan job."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, CompleteUploadRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await complete_file_upload(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    file_id=file_id,
                    sha256_hex=payload.sha256_hex,
                    trigger_scan=payload.trigger_scan,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=202)


async def file_scan_callback_view(
    request: HttpRequest, org_id: uuid.UUID, file_id: uuid.UUID
) -> HttpResponse:
    """Receive malware scan verdict (authenticated via scanner secret or authorized actor)."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    expected_secret = os.environ.get(
        "TEAMHUB_SCANNER_SECRET",
        "dev-only-scanner-secret" if settings.DJANGO_ENV in {"development", "test"} else "",
    )
    provided_secret = (request.headers.get("X-Scanner-Secret") or "").strip()
    secret_ok = bool(expected_secret and provided_secret and provided_secret == expected_secret)

    actor_user_id: uuid.UUID | None = None
    actor_membership_id: uuid.UUID | None = None
    if not secret_ok:
        session, err = await authenticate_request(request)
        if err is not None or session is None:
            return error_response(
                request,
                status=401,
                code="unauthenticated",
                message="Scanner authentication failed.",
            )
        actor_user_id = session.user_id

    payload, body_err = parse_json_body(request, ScanCallbackRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            await set_tenant_context(conn, org_id=org_id, actor_id=actor_user_id)
            if not secret_ok:
                assert actor_user_id is not None
                actor = await load_effective_actor_context(
                    conn, org_id=org_id, user_id=actor_user_id
                )
                if actor is None:
                    return error_response(
                        request, status=404, code="not_found", message="Organization not found."
                    )
                if not authorize_action(actor, "employees.onboarding.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing permission to submit scan results.",
                    )
                actor_membership_id = actor.membership_id
            try:
                res = await apply_scan_callback(
                    conn,
                    org_id=org_id,
                    file_id=file_id,
                    verdict=payload.verdict,
                    scanner_engine=payload.scanner_engine,
                    signature_name=payload.signature_name,
                    actor_user_id=actor_user_id,
                    actor_membership_id=actor_membership_id,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=200)


async def documents_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List non-deleted documents visible to actor within tenant scope."""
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
            request, status=422, code="validation_error", message="Invalid employee_id filter."
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            items = await list_scoped_documents(conn, actor=actor, employee_id=emp_id)

    return JsonResponse({"items": items, "next_cursor": None}, status=200)


async def document_detail_view(
    request: HttpRequest, org_id: uuid.UUID, document_id: uuid.UUID
) -> HttpResponse:
    """Delete a scoped document with confirmation guard."""
    if request.method != "DELETE":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                await delete_scoped_document(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    document_id=document_id,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return HttpResponse(status=204)


async def document_download_view(
    request: HttpRequest, org_id: uuid.UUID, document_id: uuid.UUID
) -> HttpResponse:
    """Mint short-lived signed download URL after verifying clean scan and permission."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    try:
        ttl = int(request.GET.get("ttl", "60"))
    except ValueError:
        ttl = 60

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await issue_document_download(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    document_id=document_id,
                    ttl_seconds=ttl,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=200)


async def document_content_view(
    request: HttpRequest, org_id: uuid.UUID, document_id: uuid.UUID
) -> HttpResponse:
    """Stream private document bytes only when signed link and current permissions hold."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    token = (request.GET.get("token") or "").strip()
    if not token:
        return error_response(
            request, status=403, code="invalid_download_token", message="Signed token required."
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                data, content_type, filename = await read_authorized_document_bytes(
                    conn, actor=actor, document_id=document_id, token=token
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    safe_disp = re.sub(r"[^a-zA-Z0-9._-]+", "_", filename) or "document.bin"
    resp = HttpResponse(data, content_type=content_type, status=200)
    resp["Cache-Control"] = "private, no-store"
    resp["Content-Disposition"] = f'attachment; filename="{safe_disp}"'
    return resp


async def onboarding_templates_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List active onboarding template versions for org_id."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "employees.onboarding.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing employees.onboarding.manage capability.",
                )
            await seed_default_onboarding_template(conn, org_id=org_id)
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT
                        id, name, version_number, status,
                        required_documents, required_policies, default_fields
                    FROM people_onboarding_template_version
                    WHERE org_id = %s
                    ORDER BY name ASC, version_number DESC
                    """,
                    (org_id,),
                )
                rows = await cur.fetchall()

    items = [
        {
            "id": str(r[0]),
            "name": r[1],
            "version_number": int(r[2]),
            "status": r[3],
            "required_documents": r[4] if isinstance(r[4], list) else json.loads(r[4] or "[]"),
            "required_policies": r[5] if isinstance(r[5], list) else json.loads(r[5] or "[]"),
            "default_fields": r[6] if isinstance(r[6], dict) else json.loads(r[6] or "{}"),
        }
        for r in rows
    ]
    return JsonResponse({"items": items, "next_cursor": None}, status=200)


async def onboarding_drafts_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List or create versioned onboarding drafts."""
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
                if not authorize_action(actor, "employees.onboarding.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing employees.onboarding.manage capability.",
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            id, mode, template_version_id, current_step,
                            status, payload, submitted_employee_id, version, updated_at
                        FROM people_onboarding_draft
                        WHERE org_id = %s AND status != 'abandoned'
                        ORDER BY updated_at DESC
                        LIMIT 50
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        items = [
            {
                "id": str(r[0]),
                "mode": r[1],
                "template_version_id": str(r[2]) if r[2] else None,
                "current_step": int(r[3]),
                "status": r[4],
                "payload": r[5] if isinstance(r[5], dict) else json.loads(r[5] or "{}"),
                "submitted_employee_id": str(r[6]) if r[6] else None,
                "version": int(r[7]),
                "updated_at": r[8].isoformat(),
            }
            for r in rows
        ]
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, OnboardingDraftCreateRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                draft = await create_onboarding_draft(
                    conn,
                    actor=actor,
                    mode=payload.mode,
                    template_version_id=payload.template_version_id,
                    current_step=payload.current_step,
                    payload=payload.payload,
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(draft, status=201)


async def onboarding_draft_detail_view(
    request: HttpRequest, org_id: uuid.UUID, draft_id: uuid.UUID
) -> HttpResponse:
    """Get, update (with If-Match), or abandon an onboarding draft."""
    if request.method not in {"GET", "PATCH", "DELETE"}:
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
                if not authorize_action(actor, "employees.onboarding.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing employees.onboarding.manage capability.",
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            id, mode, template_version_id, current_step,
                            status, payload, submitted_employee_id, version, updated_at
                        FROM people_onboarding_draft
                        WHERE org_id = %s AND id = %s
                        """,
                        (org_id, draft_id),
                    )
                    row = await cur.fetchone()
        if row is None:
            return error_response(request, status=404, code="not_found", message="Draft not found.")
        return JsonResponse(
            {
                "id": str(row[0]),
                "mode": row[1],
                "template_version_id": str(row[2]) if row[2] else None,
                "current_step": int(row[3]),
                "status": row[4],
                "payload": row[5] if isinstance(row[5], dict) else json.loads(row[5] or "{}"),
                "submitted_employee_id": str(row[6]) if row[6] else None,
                "version": int(row[7]),
                "updated_at": row[8].isoformat(),
            },
            status=200,
        )

    expected_ver, ver_err = _parse_if_match(request)
    if ver_err is not None or expected_ver is None:
        return ver_err  # type: ignore[return-value]

    if request.method == "DELETE":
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
                    await update_onboarding_draft(
                        conn,
                        actor=actor,
                        draft_id=draft_id,
                        expected_version=expected_ver,
                        mode=None,
                        current_step=None,
                        status_val="abandoned",
                        payload=None,
                    )
                except DomainError as exc:
                    return _domain_err(request, exc)
        return HttpResponse(status=204)

    payload, body_err = parse_json_body(request, OnboardingDraftPatchRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                updated = await update_onboarding_draft(
                    conn,
                    actor=actor,
                    draft_id=draft_id,
                    expected_version=expected_ver,
                    mode=payload.mode,
                    current_step=payload.current_step,
                    status_val=payload.status,
                    payload=payload.payload,
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(updated, status=200)


async def onboarding_draft_submit_view(
    request: HttpRequest, org_id: uuid.UUID, draft_id: uuid.UUID
) -> HttpResponse:
    """Create employee transactionally from a validated onboarding draft."""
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

    payload, body_err = parse_json_body(request, OnboardingDraftSubmitRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                status_code, body = await submit_onboarding_draft(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    draft_id=draft_id,
                    idempotency_key=idem_key,
                    send_invite=payload.send_invite,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(body, status=status_code)


async def onboarding_imports_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List staged batches or run dry-run validation diagnostics for a batch upload."""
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
                if not authorize_action(actor, "employees.onboarding.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing employees.onboarding.manage capability.",
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            id, file_name, status, total_rows, valid_rows,
                            invalid_rows, committed_rows, version, created_at
                        FROM people_import_batch
                        WHERE org_id = %s
                        ORDER BY created_at DESC
                        LIMIT 25
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        items = [
            {
                "batch_id": str(r[0]),
                "file_name": r[1],
                "status": r[2],
                "total_rows": int(r[3]),
                "valid_rows": int(r[4]),
                "invalid_rows": int(r[5]),
                "committed_rows": int(r[6]),
                "version": int(r[7]),
                "created_at": r[8].isoformat(),
            }
            for r in rows
        ]
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, CreateImportBatchRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                res = await stage_import_batch(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    file_name=payload.file_name,
                    template_version_id=payload.template_version_id,
                    shared_config=payload.shared_config,
                    rows=[r.model_dump() for r in payload.rows],
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(res, status=201)


async def onboarding_import_detail_view(
    request: HttpRequest, org_id: uuid.UUID, batch_id: uuid.UUID
) -> HttpResponse:
    """Return batch summary and per-row dry-run/commit diagnostics."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "employees.onboarding.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing employees.onboarding.manage capability.",
                )
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT
                        id, file_name, status, total_rows,
                        valid_rows, invalid_rows, committed_rows
                    FROM people_import_batch
                    WHERE org_id = %s AND id = %s
                    """,
                    (org_id, batch_id),
                )
                batch = await cur.fetchone()
                if batch is None:
                    return error_response(
                        request, status=404, code="not_found", message="Import batch not found."
                    )
                await cur.execute(
                    """
                    SELECT
                        row_index, row_key, status, diagnostics,
                        normalized_payload, created_employee_id, error_message
                    FROM people_import_row
                    WHERE org_id = %s AND batch_id = %s
                    ORDER BY row_index ASC
                    """,
                    (org_id, batch_id),
                )
                row_rows = await cur.fetchall()

    return JsonResponse(
        {
            "batch_id": str(batch[0]),
            "file_name": batch[1],
            "status": batch[2],
            "total_rows": int(batch[3]),
            "valid_rows": int(batch[4]),
            "invalid_rows": int(batch[5]),
            "committed_rows": int(batch[6]),
            "rows": [
                {
                    "row_index": int(r[0]),
                    "row_key": r[1],
                    "status": r[2],
                    "diagnostics": r[3] if isinstance(r[3], list) else json.loads(r[3] or "[]"),
                    "normalized": r[4] if isinstance(r[4], dict) else json.loads(r[4] or "{}"),
                    "created_employee_id": str(r[5]) if r[5] else None,
                    "error_message": r[6],
                }
                for r in row_rows
            ],
        },
        status=200,
    )


async def onboarding_import_commit_view(
    request: HttpRequest, org_id: uuid.UUID, batch_id: uuid.UUID
) -> HttpResponse:
    """Commit staged valid rows by row_key with savepoint isolation and replay safety."""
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

    payload, body_err = parse_json_body(request, CommitImportBatchRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            try:
                status_code, body = await commit_import_batch(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    batch_id=batch_id,
                    row_keys=payload.row_keys,
                    skip_invalid=payload.skip_invalid,
                    idempotency_key=idem_key,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)

    return JsonResponse(body, status=status_code)


async def org_units_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return scoped departments and teams for authorized selectors."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(conn, org_id=org_id, user_id=session.user_id)
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if (
                actor.capabilities.get("employees.directory.read", "none") == "none"
                and actor.capabilities.get("employees.onboarding.manage", "none") == "none"
                and actor.capabilities.get("admin.roles.manage", "none") == "none"
            ):
                return error_response(
                    request, status=403, code="forbidden", message="Missing directory capability."
                )

            dir_scope = actor.capabilities.get("employees.directory.read", "none")
            has_org_view = (
                dir_scope == "org"
                or authorize_action(actor, "employees.onboarding.manage")
                or authorize_action(actor, "admin.roles.manage")
            )
            async with conn.cursor() as cur:
                if has_org_view:
                    await cur.execute(
                        "SELECT id, name, code FROM tenancy_department "
                        "WHERE org_id = %s ORDER BY name ASC",
                        (org_id,),
                    )
                    dept_rows = await cur.fetchall()
                    await cur.execute(
                        "SELECT id, name, department_id FROM tenancy_team "
                        "WHERE org_id = %s ORDER BY name ASC",
                        (org_id,),
                    )
                    team_rows = await cur.fetchall()
                else:
                    team_ids = list(actor.team_ids)
                    await cur.execute(
                        """
                        SELECT DISTINCT t.id, t.name, t.department_id
                        FROM tenancy_team t
                        WHERE t.org_id = %s AND t.id = ANY(%s)
                        ORDER BY t.name ASC
                        """,
                        (org_id, team_ids),
                    )
                    team_rows = await cur.fetchall()
                    dept_ids = [r[2] for r in team_rows if r[2] is not None]
                    if dept_ids:
                        await cur.execute(
                            "SELECT id, name, code FROM tenancy_department "
                            "WHERE org_id = %s AND id = ANY(%s) ORDER BY name ASC",
                            (org_id, dept_ids),
                        )
                        dept_rows = await cur.fetchall()
                    else:
                        dept_rows = []

    return JsonResponse(
        {
            "departments": [{"id": str(r[0]), "name": r[1], "code": r[2]} for r in dept_rows],
            "teams": [
                {
                    "id": str(r[0]),
                    "name": r[1],
                    "department_id": str(r[2]) if r[2] else None,
                }
                for r in team_rows
            ],
        },
        status=200,
    )
