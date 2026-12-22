"""Async tenant context, delegation, and configuration HTTP handlers."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.identity.api import authenticate_request
from apps.identity.mfa import has_fresh_step_up
from apps.platform.audit import list_admin_audit_events, record_audit_event
from apps.platform.cache import bump_auth_epoch
from apps.platform.db import acquire_connection, set_tenant_context
from apps.platform.http import error_response, get_request_id, parse_json_body
from apps.platform.idempotency import (
    complete_idempotency,
    compute_request_hash,
    reserve_idempotency,
)
from apps.platform.outbox import enqueue_outbox_event
from apps.tenancy.policies import (
    CAPABILITY_CATALOG,
    SCOPE_RANK,
    authorize_action,
    load_effective_actor_context,
    scope_within_ceiling,
)
from apps.tenancy.schemas import (
    AssignGrantRequest,
    CreateConfigRevisionRequest,
    CreateCustomRoleRequest,
    PublishConfigRevisionRequest,
    RevokeGrantRequest,
    UpdateConfigRevisionRequest,
)


def _min_scope(a: str | None, b: str | None) -> str | None:
    if a not in SCOPE_RANK or b not in SCOPE_RANK:
        return None
    return a if SCOPE_RANK[a] <= SCOPE_RANK[b] else b


def _validate_delegated_capabilities(
    requested: dict[str, str],
    *,
    actor_caps: dict[str, str],
    actor_ceilings: dict[str, str],
    parent_caps: dict[str, str] | None = None,
) -> tuple[bool, str | None]:
    for cap, scope in requested.items():
        if cap not in CAPABILITY_CATALOG:
            return False, f"Unknown capability: {cap}"
        ceiling = _min_scope(actor_caps.get(cap), actor_ceilings.get(cap))
        if parent_caps is not None:
            ceiling = _min_scope(ceiling, parent_caps.get(cap))
        if not scope_within_ceiling(scope, ceiling):
            return False, f"Capability '{cap}' with scope '{scope}' exceeds delegation ceiling."
    return True, None


async def org_context_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return actor's effective capabilities and scope metadata for the target organization."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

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
                    request,
                    status=404,
                    code="not_found",
                    message="Organization not found.",
                )
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT revision_number, effective_date, settings_payload
                    FROM tenancy_org_config_revision
                    WHERE org_id = %s
                      AND status = 'published'
                      AND effective_date <= CURRENT_DATE
                    ORDER BY effective_date DESC, revision_number DESC
                    LIMIT 1
                    """,
                    (org_id,),
                )
                cfg_row = await cur.fetchone()

    active_cfg = None
    enabled_modules: list[str] = []
    if cfg_row is not None:
        payload_dict = (
            cfg_row[2] if isinstance(cfg_row[2], dict) else json.loads(cfg_row[2] or "{}")
        )
        enabled_modules = list(payload_dict.get("enabled_modules", []))
        active_cfg = {
            "revision_number": cfg_row[0],
            "effective_date": cfg_row[1].isoformat() if cfg_row[1] else None,
            "settings_payload": payload_dict,
        }

    return JsonResponse(
        {
            "org_id": str(actor.org_id),
            "membership_id": str(actor.membership_id),
            "is_org_admin": actor.is_org_admin,
            "capabilities": actor.capabilities,
            "delegation_ceilings": actor.delegation_ceilings,
            "team_ids": [str(tid) for tid in sorted(actor.team_ids, key=str)],
            "junior_membership_ids": [
                str(mid) for mid in sorted(actor.junior_membership_ids, key=str)
            ],
            "enabled_modules": enabled_modules,
            "config_revision": active_cfg,
        },
        status=200,
    )


async def roles_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create delegated custom role templates within actor ceilings."""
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
                if not authorize_action(actor, "admin.roles.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing admin.roles.manage capability.",
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            rt.id, rt.slug, rt.name, rt.is_system, rt.parent_template_id,
                            rv.id, rv.version_number, rv.capabilities, rv.delegation_ceiling
                        FROM tenancy_role_template rt
                        JOIN tenancy_role_version rv
                          ON rv.org_id = rt.org_id AND rv.role_template_id = rt.id
                        WHERE rt.org_id = %s
                        ORDER BY rt.is_system DESC, rt.slug ASC, rv.version_number DESC
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        items = [
            {
                "template_id": str(r[0]),
                "slug": r[1],
                "name": r[2],
                "is_system": r[3],
                "parent_template_id": str(r[4]) if r[4] else None,
                "version_id": str(r[5]),
                "version_number": r[6],
                "capabilities": r[7],
                "delegation_ceiling": r[8],
            }
            for r in rows
        ]
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    # POST: Create delegated custom role template + version 1
    payload, body_err = parse_json_body(request, CreateCustomRoleRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    tmpl_id = uuid.uuid4()
    ver_id = uuid.uuid4()
    idem_key = (request.headers.get("Idempotency-Key") or "").strip()
    req_hash = compute_request_hash(payload.model_dump(mode="json"))

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "admin.roles.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.roles.manage capability.",
                )

            idem_record_id: uuid.UUID | None = None
            if idem_key:
                res = await reserve_idempotency(
                    conn,
                    org_id=org_id,
                    actor_membership_id=actor.membership_id,
                    command_name="tenancy.role.create",
                    idempotency_key=idem_key,
                    request_hash=req_hash,
                )
                if res.outcome == "replay":
                    return JsonResponse(res.response_body or {}, status=res.response_status or 201)
                if res.outcome == "mismatch":
                    return error_response(
                        request,
                        status=409,
                        code="idempotency_key_reused",
                        message="Idempotency-Key reused with a different request payload.",
                    )
                if res.outcome == "in_progress":
                    return error_response(
                        request,
                        status=409,
                        code="idempotency_in_progress",
                        message="An identical request is currently in progress.",
                    )
                idem_record_id = res.record_id

            parent_caps: dict[str, str] | None = None
            if payload.parent_template_id is not None:
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT capabilities
                        FROM tenancy_role_version
                        WHERE org_id = %s AND role_template_id = %s
                        ORDER BY version_number DESC
                        LIMIT 1
                        """,
                        (org_id, payload.parent_template_id),
                    )
                    prow = await cur.fetchone()
                if prow is None:
                    return error_response(
                        request,
                        status=404,
                        code="parent_not_found",
                        message="Parent role template not found.",
                    )
                parent_caps = prow[0] if isinstance(prow[0], dict) else json.loads(prow[0] or "{}")

            ok, reason = _validate_delegated_capabilities(
                payload.capabilities,
                actor_caps=actor.capabilities,
                actor_ceilings=actor.delegation_ceilings,
                parent_caps=parent_caps,
            )
            if not ok:
                return error_response(
                    request,
                    status=403,
                    code="delegation_ceiling_exceeded",
                    message=reason or "Requested capability exceeds delegation ceiling.",
                )

            # Delegation ceiling granted to the custom role cannot exceed its own capabilities
            ok_ceil, reason_ceil = _validate_delegated_capabilities(
                payload.delegation_ceiling,
                actor_caps=payload.capabilities,
                actor_ceilings=actor.delegation_ceilings,
                parent_caps=parent_caps,
            )
            if not ok_ceil:
                return error_response(
                    request,
                    status=403,
                    code="delegation_ceiling_exceeded",
                    message=reason_ceil or "Sub-role delegation ceiling exceeds allowed bounds.",
                )

            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT 1 FROM tenancy_role_template WHERE org_id = %s AND slug = %s",
                    (org_id, payload.slug),
                )
                if await cur.fetchone() is not None:
                    return error_response(
                        request,
                        status=409,
                        code="role_slug_conflict",
                        message="A role template with this slug already exists.",
                    )

            await conn.execute(
                """
                INSERT INTO tenancy_role_template (
                    id, org_id, slug, name, is_system, parent_template_id, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, false, %s, now(), now())
                """,
                (tmpl_id, org_id, payload.slug, payload.name, payload.parent_template_id),
            )
            await conn.execute(
                """
                INSERT INTO tenancy_role_version (
                    id, org_id, role_template_id, version_number,
                    capabilities, delegation_ceiling, created_at
                )
                VALUES (%s, %s, %s, 1, %s::jsonb, %s::jsonb, now())
                """,
                (
                    ver_id,
                    org_id,
                    tmpl_id,
                    json.dumps(payload.capabilities),
                    json.dumps(payload.delegation_ceiling),
                ),
            )
            await record_audit_event(
                conn,
                org_id=org_id,
                classification="admin",
                actor_user_id=session.user_id,
                actor_membership_id=actor.membership_id,
                effective_capability="admin.roles.manage",
                action="role_template.created",
                resource_type="role_template",
                resource_id=str(tmpl_id),
                correlation_id=get_request_id(request),
                safe_changes={"slug": payload.slug, "capabilities": payload.capabilities},
            )
            response_body = {
                "template_id": str(tmpl_id),
                "version_id": str(ver_id),
                "slug": payload.slug,
                "name": payload.name,
                "capabilities": payload.capabilities,
                "delegation_ceiling": payload.delegation_ceiling,
            }
            if idem_record_id is not None:
                await complete_idempotency(
                    conn,
                    record_id=idem_record_id,
                    response_status=201,
                    response_body=response_body,
                )

    return JsonResponse(response_body, status=201)


async def grants_assign_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Grant a role version or explicit capability to a membership within delegation ceilings."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, AssignGrantRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if payload.role_version_id is None and (payload.capability is None or payload.scope is None):
        return error_response(
            request,
            status=422,
            code="validation_error",
            message="Provide either role_version_id or capability + scope.",
        )

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    if_match = request.headers.get("If-Match")
    expected_version: int | None = None
    if if_match is not None:
        cleaned = if_match.strip().strip('"')
        if not cleaned.isdigit():
            return error_response(
                request, status=412, code="precondition_failed", message="Invalid If-Match header."
            )
        expected_version = int(cleaned)

    effective_from = payload.effective_from or datetime.now(UTC).date()
    grant_id = uuid.uuid4()

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "admin.roles.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.roles.manage capability.",
                )

            if payload.membership_id == actor.membership_id:
                return error_response(
                    request,
                    status=403,
                    code="self_grant_forbidden",
                    message="Administrators cannot grant roles or capabilities to themselves.",
                )

            # Lock actor membership and target membership in deterministic order to serialize
            # concurrent grant mutations vs membership revocations.
            first_id, second_id = sorted([actor.membership_id, payload.membership_id], key=str)
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, status, version
                    FROM tenancy_membership
                    WHERE org_id = %s AND id = ANY(%s)
                    ORDER BY id ASC
                    FOR UPDATE
                    """,
                    (org_id, [first_id, second_id]),
                )
                locked_rows = {r[0]: (r[1], r[2]) for r in await cur.fetchall()}

            actor_state = locked_rows.get(actor.membership_id)
            target_state = locked_rows.get(payload.membership_id)
            if actor_state is None or actor_state[0] != "active":
                return error_response(
                    request, status=403, code="forbidden", message="Actor membership is inactive."
                )
            if target_state is None:
                return error_response(
                    request, status=404, code="not_found", message="Target membership not found."
                )
            if target_state[0] != "active":
                return error_response(
                    request,
                    status=409,
                    code="membership_inactive",
                    message="Cannot grant capabilities to an inactive membership.",
                )
            if expected_version is not None and target_state[1] != expected_version:
                return error_response(
                    request,
                    status=412,
                    code="stale_version",
                    message="Target membership version is stale.",
                )

            if payload.role_version_id is not None:
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT capabilities FROM tenancy_role_version "
                        "WHERE org_id = %s AND id = %s",
                        (org_id, payload.role_version_id),
                    )
                    rv_row = await cur.fetchone()
                if rv_row is None:
                    return error_response(
                        request, status=404, code="not_found", message="Role version not found."
                    )
                rv_caps = (
                    rv_row[0] if isinstance(rv_row[0], dict) else json.loads(rv_row[0] or "{}")
                )
                ok, reason = _validate_delegated_capabilities(
                    rv_caps,
                    actor_caps=actor.capabilities,
                    actor_ceilings=actor.delegation_ceilings,
                )
                if not ok:
                    return error_response(
                        request,
                        status=403,
                        code="delegation_ceiling_exceeded",
                        message=reason or "Role exceeds delegation ceiling.",
                    )
                await conn.execute(
                    """
                    INSERT INTO tenancy_role_grant (
                        id, org_id, membership_id, role_version_id, granted_by_membership_id,
                        effective_from, effective_to, revoked_at, created_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, NULL, now())
                    """,
                    (
                        grant_id,
                        org_id,
                        payload.membership_id,
                        payload.role_version_id,
                        actor.membership_id,
                        effective_from,
                        payload.effective_to,
                    ),
                )
            else:
                assert payload.capability is not None and payload.scope is not None
                ok, reason = _validate_delegated_capabilities(
                    {payload.capability: payload.scope},
                    actor_caps=actor.capabilities,
                    actor_ceilings=actor.delegation_ceilings,
                )
                if not ok:
                    return error_response(
                        request,
                        status=403,
                        code="delegation_ceiling_exceeded",
                        message=reason or "Capability grant exceeds delegation ceiling.",
                    )
                await conn.execute(
                    """
                    INSERT INTO tenancy_capability_grant (
                        id, org_id, membership_id, capability, scope, granted_by_membership_id,
                        effective_from, effective_to, revoked_at, created_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NULL, now())
                    """,
                    (
                        grant_id,
                        org_id,
                        payload.membership_id,
                        payload.capability,
                        payload.scope,
                        actor.membership_id,
                        effective_from,
                        payload.effective_to,
                    ),
                )

            await conn.execute(
                """
                UPDATE tenancy_membership
                SET version = version + 1, updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (org_id, payload.membership_id),
            )
            await bump_auth_epoch(conn, org_id)
            await record_audit_event(
                conn,
                org_id=org_id,
                classification="security",
                actor_user_id=session.user_id,
                actor_membership_id=actor.membership_id,
                effective_capability="admin.roles.manage",
                action="grant.assigned",
                resource_type="membership",
                resource_id=str(payload.membership_id),
                correlation_id=get_request_id(request),
                safe_changes={
                    "grant_id": str(grant_id),
                    "role_version_id": str(payload.role_version_id)
                    if payload.role_version_id
                    else None,
                    "capability": payload.capability,
                    "scope": payload.scope,
                },
            )

    return JsonResponse(
        {"grant_id": str(grant_id), "membership_version": target_state[1] + 1},
        status=201,
    )


async def grants_revoke_view(
    request: HttpRequest, org_id: uuid.UUID, grant_id: uuid.UUID
) -> HttpResponse:
    """Revoke a role or capability grant inside an organization."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, RevokeGrantRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    table = "tenancy_role_grant" if payload.kind == "role" else "tenancy_capability_grant"
    async with acquire_connection() as conn:
        async with conn.transaction():
            await set_tenant_context(conn, org_id=org_id, actor_id=session.user_id)
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "admin.roles.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.roles.manage capability.",
                )

            async with conn.cursor() as cur:
                await cur.execute(
                    f"""
                    UPDATE {table}
                    SET revoked_at = now()
                    WHERE org_id = %s AND id = %s AND revoked_at IS NULL
                    RETURNING membership_id
                    """,
                    (org_id, grant_id),
                )
                row = await cur.fetchone()
            if row is None:
                return error_response(
                    request, status=404, code="not_found", message="Grant not found."
                )
            await conn.execute(
                """
                UPDATE tenancy_membership
                SET version = version + 1, updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (org_id, row[0]),
            )
            await bump_auth_epoch(conn, org_id)
            await record_audit_event(
                conn,
                org_id=org_id,
                classification="security",
                actor_user_id=session.user_id,
                actor_membership_id=actor.membership_id,
                effective_capability="admin.roles.manage",
                action="grant.revoked",
                resource_type="grant",
                resource_id=str(grant_id),
                correlation_id=get_request_id(request),
                safe_changes={"kind": payload.kind, "target_membership_id": str(row[0])},
            )

    return HttpResponse(status=204)


def _parse_if_match_version(request: HttpRequest) -> tuple[int | None, HttpResponse | None]:
    raw = request.headers.get("If-Match")
    if raw is None:
        return None, error_response(
            request, status=412, code="precondition_required", message="If-Match header required."
        )
    cleaned = raw.strip().strip('"')
    if not cleaned.isdigit():
        return None, error_response(
            request, status=412, code="precondition_failed", message="Invalid If-Match header."
        )
    return int(cleaned), None


async def config_revisions_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List or draft a versioned organization configuration revision."""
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
                if not authorize_action(actor, "admin.org_settings.manage"):
                    return error_response(
                        request,
                        status=403,
                        code="forbidden",
                        message="Missing admin.org_settings.manage capability.",
                    )
                async with conn.cursor() as cur:
                    await cur.execute(
                        """
                        SELECT
                            id, revision_number, status, effective_date,
                            settings_payload, version, published_at, created_at
                        FROM tenancy_org_config_revision
                        WHERE org_id = %s
                        ORDER BY revision_number DESC
                        """,
                        (org_id,),
                    )
                    rows = await cur.fetchall()
        items = [
            {
                "id": str(r[0]),
                "revision_number": r[1],
                "status": r[2],
                "effective_date": r[3].isoformat() if r[3] else None,
                "settings_payload": r[4],
                "version": r[5],
                "published_at": r[6].isoformat() if r[6] else None,
                "created_at": r[7].isoformat(),
            }
            for r in rows
        ]
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    # POST: Create draft revision
    payload, body_err = parse_json_body(request, CreateConfigRevisionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    rev_id = uuid.uuid4()
    settings_json = payload.settings_payload.model_dump(mode="json")

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "admin.org_settings.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.org_settings.manage capability.",
                )

            await conn.execute(
                "SELECT id FROM tenancy_organization WHERE id = %s FOR UPDATE",
                (org_id,),
            )
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT COALESCE(MAX(revision_number), 0) "
                    "FROM tenancy_org_config_revision WHERE org_id = %s",
                    (org_id,),
                )
                max_row = await cur.fetchone()
            next_rev = (max_row[0] if max_row else 0) + 1

            await conn.execute(
                """
                INSERT INTO tenancy_org_config_revision (
                    id, org_id, revision_number, status, effective_date,
                    settings_payload, version, created_by_membership_id,
                    published_by_membership_id, published_at, created_at, updated_at
                )
                VALUES (%s, %s, %s, 'draft', %s, %s::jsonb, 1, %s, NULL, NULL, now(), now())
                """,
                (
                    rev_id,
                    org_id,
                    next_rev,
                    payload.effective_date,
                    json.dumps(settings_json),
                    actor.membership_id,
                ),
            )
            await record_audit_event(
                conn,
                org_id=org_id,
                classification="admin",
                actor_user_id=session.user_id,
                actor_membership_id=actor.membership_id,
                effective_capability="admin.org_settings.manage",
                action="config_revision.draft_created",
                resource_type="org_config_revision",
                resource_id=str(rev_id),
                correlation_id=get_request_id(request),
                safe_changes={"revision_number": next_rev},
            )

    return JsonResponse(
        {
            "id": str(rev_id),
            "revision_number": next_rev,
            "status": "draft",
            "effective_date": (
                payload.effective_date.isoformat() if payload.effective_date else None
            ),
            "settings_payload": settings_json,
            "version": 1,
        },
        status=201,
    )


async def config_revision_detail_view(
    request: HttpRequest, org_id: uuid.UUID, rev_id: uuid.UUID
) -> HttpResponse:
    """Update a draft configuration revision (rejects published/superseded edits)."""
    if request.method != "PATCH":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    expected_ver, match_err = _parse_if_match_version(request)
    if match_err is not None or expected_ver is None:
        return match_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, UpdateConfigRevisionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    settings_json = payload.settings_payload.model_dump(mode="json")

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "admin.org_settings.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.org_settings.manage capability.",
                )

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT status, version
                    FROM tenancy_org_config_revision
                    WHERE org_id = %s AND id = %s
                    FOR UPDATE
                    """,
                    (org_id, rev_id),
                )
                row = await cur.fetchone()
            if row is None:
                return error_response(
                    request, status=404, code="not_found", message="Revision not found."
                )
            status_val, current_ver = row
            if status_val != "draft":
                return error_response(
                    request,
                    status=409,
                    code="revision_immutable",
                    message="Published or superseded revisions cannot be modified.",
                )
            if current_ver != expected_ver:
                return error_response(
                    request, status=412, code="stale_version", message="Revision version is stale."
                )

            await conn.execute(
                """
                UPDATE tenancy_org_config_revision
                SET settings_payload = %s::jsonb,
                    effective_date = %s,
                    version = version + 1,
                    updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (json.dumps(settings_json), payload.effective_date, org_id, rev_id),
            )

    return JsonResponse(
        {
            "id": str(rev_id),
            "status": "draft",
            "effective_date": (
                payload.effective_date.isoformat() if payload.effective_date else None
            ),
            "settings_payload": settings_json,
            "version": expected_ver + 1,
        },
        status=200,
    )


async def config_revision_publish_view(
    request: HttpRequest, org_id: uuid.UUID, rev_id: uuid.UUID
) -> HttpResponse:
    """Publish a draft configuration revision and freeze it."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    expected_ver, match_err = _parse_if_match_version(request)
    if match_err is not None or expected_ver is None:
        return match_err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, PublishConfigRevisionRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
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
            if not authorize_action(actor, "admin.org_settings.manage"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing admin.org_settings.manage capability.",
                )

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT status, version, revision_number, settings_payload
                    FROM tenancy_org_config_revision
                    WHERE org_id = %s AND id = %s
                    FOR UPDATE
                    """,
                    (org_id, rev_id),
                )
                row = await cur.fetchone()
            if row is None:
                return error_response(
                    request, status=404, code="not_found", message="Revision not found."
                )
            status_val, current_ver, rev_num, settings_payload = row
            if status_val != "draft":
                return error_response(
                    request,
                    status=409,
                    code="revision_already_published",
                    message="Only draft revisions can be published.",
                )
            if current_ver != expected_ver:
                return error_response(
                    request, status=412, code="stale_version", message="Revision version is stale."
                )

            now = datetime.now(UTC)
            await conn.execute(
                """
                UPDATE tenancy_org_config_revision
                SET status = 'published',
                    effective_date = %s,
                    published_by_membership_id = %s,
                    published_at = %s,
                    version = version + 1,
                    updated_at = %s
                WHERE org_id = %s AND id = %s
                """,
                (payload.effective_date, actor.membership_id, now, now, org_id, rev_id),
            )
            await record_audit_event(
                conn,
                org_id=org_id,
                classification="admin",
                actor_user_id=session.user_id,
                actor_membership_id=actor.membership_id,
                effective_capability="admin.org_settings.manage",
                action="config_revision.published",
                resource_type="org_config_revision",
                resource_id=str(rev_id),
                correlation_id=get_request_id(request),
                safe_changes={
                    "revision_number": rev_num,
                    "effective_date": payload.effective_date.isoformat(),
                },
            )
            await enqueue_outbox_event(
                conn,
                org_id=org_id,
                logical_event_id=f"config_revision.published:{rev_id}",
                event_type="tenancy.config_revision.published",
                payload={
                    "revision_id": str(rev_id),
                    "revision_number": rev_num,
                    "effective_date": payload.effective_date.isoformat(),
                },
            )

    return JsonResponse(
        {
            "id": str(rev_id),
            "revision_number": rev_num,
            "status": "published",
            "effective_date": payload.effective_date.isoformat(),
            "settings_payload": settings_payload,
            "version": expected_ver + 1,
            "published_at": now.isoformat(),
        },
        status=200,
    )


async def admin_audit_events_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return redacted administrative/security audit projection for authorized admins."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    limit_raw = request.GET.get("limit", "50")
    if not limit_raw.isdigit():
        return error_response(
            request,
            status=422,
            code="validation_error",
            message="limit must be a positive integer.",
            field_errors={"limit": ["Must be a positive integer."]},
        )
    limit = int(limit_raw)
    cursor = request.GET.get("cursor")

    async with acquire_connection() as conn:
        async with conn.transaction():
            actor = await load_effective_actor_context(
                conn, org_id=org_id, user_id=session.user_id
            )
            if actor is None:
                return error_response(
                    request, status=404, code="not_found", message="Organization not found."
                )
            if not authorize_action(actor, "audit.admin.read"):
                return error_response(
                    request,
                    status=403,
                    code="forbidden",
                    message="Missing audit.admin.read capability.",
                )
            items, next_cursor = await list_admin_audit_events(
                conn, org_id=org_id, limit=limit, cursor=cursor
            )

    return JsonResponse({"items": items, "next_cursor": next_cursor}, status=200)


async def job_status_view(
    request: HttpRequest, org_id: uuid.UUID, job_id: uuid.UUID
) -> HttpResponse:
    """Return tenant-scoped job progress and status."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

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
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, status, progress, result_url, error_code
                    FROM platform_job
                    WHERE org_id = %s AND id = %s
                    """,
                    (org_id, job_id),
                )
                row = await cur.fetchone()

    if row is None:
        return error_response(request, status=404, code="not_found", message="Job not found.")

    return JsonResponse(
        {
            "id": str(row[0]),
            "status": row[1],
            "progress": row[2],
            "result_url": row[3],
            "error_code": row[4],
        },
        status=200,
    )
