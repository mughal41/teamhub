"""Async identity and session lifecycle HTTP handlers."""

from __future__ import annotations

import uuid

import psycopg
from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.identity.mfa import (
    generate_totp_secret,
    has_fresh_step_up,
    verify_totp_code,
)
from apps.identity.schemas import (
    InvitationAcceptPayload,
    LoginRequest,
    MembershipSummaryDTO,
    MfaEnablePayload,
    PasswordResetConfirmPayload,
    PasswordResetRequestPayload,
    SessionInfoDTO,
    StepUpPayload,
    SwitchOrgRequest,
    UserSummaryDTO,
)
from apps.identity.security import hash_password, verify_password
from apps.identity.sessions import (
    SESSION_COOKIE_NAME,
    AuthenticatedSession,
    clear_session_cookie,
    create_session,
    extract_client_meta,
    list_user_memberships,
    lookup_session_by_token,
    revoke_all_user_sessions,
    revoke_session_by_id,
    revoke_session_by_token,
    rotate_session,
    set_session_cookie,
)
from apps.identity.tokens import (
    consume_invitation_token,
    consume_password_reset_token,
    issue_password_reset_token,
)
from apps.platform.csrf import issue_csrf_token
from apps.platform.db import acquire_connection, set_tenant_context
from apps.platform.http import error_response, parse_json_body
from apps.platform.throttle import check_auth_throttle


async def csrf_token_view(request: HttpRequest) -> HttpResponse:
    """Issue a same-origin double-submit CSRF cookie and return the token."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    resp = JsonResponse({}, status=200)
    token = issue_csrf_token(resp, request)
    resp.content = JsonResponse({"csrf_token": token}, status=200).content
    resp["Cache-Control"] = "no-store"
    return resp


async def authenticate_request(
    request: HttpRequest,
) -> tuple[AuthenticatedSession | None, JsonResponse | None]:
    """Authenticate an incoming request from its opaque session cookie."""
    raw_token = request.COOKIES.get(SESSION_COOKIE_NAME, "")
    if not raw_token:
        return None, error_response(
            request,
            status=401,
            code="unauthenticated",
            message="Authentication required.",
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            session = await lookup_session_by_token(conn, raw_token)
    if session is None:
        resp = error_response(
            request,
            status=401,
            code="unauthenticated",
            message="Session is invalid or expired.",
        )
        clear_session_cookie(resp)
        return None, resp
    return session, None


async def login_view(request: HttpRequest) -> HttpResponse:
    """Authenticate credentials, rotate any prior session, and set an HttpOnly cookie."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    payload, err = parse_json_body(request, LoginRequest)
    if err is not None or payload is None:
        return err  # type: ignore[return-value]

    email_norm = payload.email.strip().lower()
    throttled = await check_auth_throttle(request, scope="login", identifier=email_norm)
    if throttled is not None:
        return throttled

    async with acquire_connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, email, full_name, password_hash, is_active, mfa_enabled, last_org_id
                FROM identity_user
                WHERE LOWER(email) = %s
                """,
                (email_norm,),
            )
            user_row = await cur.fetchone()

    password_ok = await verify_password(payload.password, user_row[3] if user_row else None)
    if user_row is None or not user_row[4] or not password_ok:
        return error_response(
            request,
            status=401,
            code="invalid_credentials",
            message="Invalid email or password.",
        )

    user_id, email, full_name, _, _, mfa_enabled, last_org_id = user_row
    ip_addr, user_agent = extract_client_meta(request)
    prior_token = request.COOKIES.get(SESSION_COOKIE_NAME, "")

    async with acquire_connection() as conn:
        async with conn.transaction():
            if prior_token:
                await revoke_session_by_token(conn, prior_token)

            memberships = await list_user_memberships(conn, user_id)
            membership_org_ids = {m.org_id for m in memberships}

            selected_org_id: uuid.UUID | None = None
            if payload.org_id is not None:
                if payload.org_id not in membership_org_ids:
                    return error_response(
                        request,
                        status=403,
                        code="org_access_denied",
                        message="No active membership for the requested organization.",
                    )
                selected_org_id = payload.org_id
            elif last_org_id is not None and last_org_id in membership_org_ids:
                selected_org_id = last_org_id
            elif memberships:
                selected_org_id = memberships[0].org_id

            session_id, raw_token, expires_at = await create_session(
                conn,
                user_id=user_id,
                active_org_id=selected_org_id,
                ip_address=ip_addr,
                user_agent=user_agent,
            )

    response = JsonResponse(
        {
            "user": UserSummaryDTO(
                id=user_id,
                email=email,
                full_name=full_name,
                mfa_enabled=mfa_enabled,
            ).model_dump(mode="json"),
            "memberships": [
                MembershipSummaryDTO(
                    membership_id=m.membership_id,
                    org_id=m.org_id,
                    org_slug=m.org_slug,
                    org_name=m.org_name,
                    status=m.status,
                    is_org_admin=m.is_org_admin,
                ).model_dump(mode="json")
                for m in memberships
            ],
            "active_org_id": str(selected_org_id) if selected_org_id else None,
            "session_id": str(session_id),
            "expires_at": expires_at.isoformat(),
        },
        status=200,
    )
    set_session_cookie(response, raw_token, request)
    return response


async def logout_view(request: HttpRequest) -> HttpResponse:
    """Revoke the active server session and clear the cookie."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    raw_token = request.COOKIES.get(SESSION_COOKIE_NAME, "")
    if raw_token:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await revoke_session_by_token(conn, raw_token)

    response = HttpResponse(status=204)
    clear_session_cookie(response)
    return response


async def me_view(request: HttpRequest) -> HttpResponse:
    """Return authenticated user profile and active memberships."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            memberships = await list_user_memberships(conn, session.user_id)

    return JsonResponse(
        {
            "user": UserSummaryDTO(
                id=session.user_id,
                email=session.email,
                full_name=session.full_name,
                mfa_enabled=session.mfa_enabled,
            ).model_dump(mode="json"),
            "memberships": [
                MembershipSummaryDTO(
                    membership_id=m.membership_id,
                    org_id=m.org_id,
                    org_slug=m.org_slug,
                    org_name=m.org_name,
                    status=m.status,
                    is_org_admin=m.is_org_admin,
                ).model_dump(mode="json")
                for m in memberships
            ],
            "active_org_id": str(session.active_org_id) if session.active_org_id else None,
            "session_id": str(session.session_id),
        },
        status=200,
    )


async def auth_session_status_view(request: HttpRequest) -> HttpResponse:
    """Return 200 session status without emitting 401 on unauthenticated browser boot."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    raw_token = request.COOKIES.get(SESSION_COOKIE_NAME, "")
    if not raw_token:
        resp = JsonResponse({"authenticated": False}, status=200)
        resp["Cache-Control"] = "no-store"
        return resp

    async with acquire_connection() as conn:
        async with conn.transaction():
            session = await lookup_session_by_token(conn, raw_token)
            if session is None:
                resp = JsonResponse({"authenticated": False}, status=200)
                clear_session_cookie(resp)
                resp["Cache-Control"] = "no-store"
                return resp
            memberships = await list_user_memberships(conn, session.user_id)

    resp = JsonResponse(
        {
            "authenticated": True,
            "user": UserSummaryDTO(
                id=session.user_id,
                email=session.email,
                full_name=session.full_name,
                mfa_enabled=session.mfa_enabled,
            ).model_dump(mode="json"),
            "memberships": [
                MembershipSummaryDTO(
                    membership_id=m.membership_id,
                    org_id=m.org_id,
                    org_slug=m.org_slug,
                    org_name=m.org_name,
                    status=m.status,
                    is_org_admin=m.is_org_admin,
                ).model_dump(mode="json")
                for m in memberships
            ],
            "active_org_id": str(session.active_org_id) if session.active_org_id else None,
            "session_id": str(session.session_id),
        },
        status=200,
    )
    resp["Cache-Control"] = "no-store"
    return resp


async def rotate_session_view(request: HttpRequest) -> HttpResponse:
    """Rotate the opaque session token for the active session."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            new_token = await rotate_session(conn, session_id=session.session_id)

    if new_token is None:
        resp = error_response(
            request,
            status=401,
            code="unauthenticated",
            message="Session is no longer active.",
        )
        clear_session_cookie(resp)
        return resp

    resp = JsonResponse({"session_id": str(session.session_id), "rotated": True}, status=200)
    set_session_cookie(resp, new_token, request)
    return resp


async def switch_org_view(request: HttpRequest) -> HttpResponse:
    """Switch active_org_id and rotate the session token."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, SwitchOrgRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            memberships = await list_user_memberships(conn, session.user_id)
            if payload.org_id not in {m.org_id for m in memberships}:
                return error_response(
                    request,
                    status=403,
                    code="org_access_denied",
                    message="No active membership for the target organization.",
                )
            new_token = await rotate_session(
                conn, session_id=session.session_id, active_org_id=payload.org_id
            )
            await conn.execute(
                "UPDATE identity_user SET last_org_id = %s, updated_at = now() WHERE id = %s",
                (payload.org_id, session.user_id),
            )

    if new_token is None:
        resp = error_response(
            request, status=401, code="unauthenticated", message="Session expired."
        )
        clear_session_cookie(resp)
        return resp

    resp = JsonResponse({"active_org_id": str(payload.org_id)}, status=200)
    set_session_cookie(resp, new_token, request)
    return resp


async def sessions_list_view(request: HttpRequest) -> HttpResponse:
    """List active unrevoked sessions for the authenticated user."""
    if request.method != "GET":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, active_org_id, expires_at, last_seen_at, created_at
                FROM identity_session
                WHERE user_id = %s
                  AND revoked_at IS NULL
                  AND expires_at > now()
                ORDER BY created_at DESC
                """,
                (session.user_id,),
            )
            rows = await cur.fetchall()

    items = [
        SessionInfoDTO(
            id=r[0],
            active_org_id=r[1],
            expires_at=r[2],
            last_seen_at=r[3],
            created_at=r[4],
            is_current=(r[0] == session.session_id),
        ).model_dump(mode="json")
        for r in rows
    ]
    return JsonResponse({"items": items, "next_cursor": None}, status=200)


async def session_revoke_view(request: HttpRequest, session_id: uuid.UUID) -> HttpResponse:
    """Revoke one session belonging to the authenticated user."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            revoked = await revoke_session_by_id(
                conn, session_id=session_id, user_id=session.user_id
            )
    if not revoked:
        return error_response(
            request, status=404, code="not_found", message="Session not found."
        )

    resp = HttpResponse(status=204)
    if session_id == session.session_id:
        clear_session_cookie(resp)
    return resp


async def sessions_revoke_all_view(request: HttpRequest) -> HttpResponse:
    """Revoke all sessions belonging to the authenticated user."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.transaction():
            await revoke_all_user_sessions(conn, user_id=session.user_id)

    resp = HttpResponse(status=204)
    clear_session_cookie(resp)
    return resp


async def password_reset_request_view(request: HttpRequest) -> HttpResponse:
    """Issue a single-use reset token when applicable and always return generic 202."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    payload, err = parse_json_body(request, PasswordResetRequestPayload)
    if err is not None or payload is None:
        return err  # type: ignore[return-value]

    email_norm = payload.email.strip().lower()
    throttled = await check_auth_throttle(
        request, scope="password_reset_request", identifier=email_norm
    )
    if throttled is not None:
        return throttled

    async with acquire_connection() as conn:
        async with conn.transaction():
            await issue_password_reset_token(conn, email=email_norm)

    return JsonResponse(
        {
            "accepted": True,
            "message": "If an account exists for that email, reset instructions have been queued.",
        },
        status=202,
    )


async def password_reset_confirm_view(request: HttpRequest) -> HttpResponse:
    """Consume a single-use password reset token, update password, and revoke sessions."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    throttled = await check_auth_throttle(request, scope="password_reset_confirm")
    if throttled is not None:
        return throttled

    payload, err = parse_json_body(request, PasswordResetConfirmPayload)
    if err is not None or payload is None:
        return err  # type: ignore[return-value]

    new_hash = await hash_password(payload.new_password)
    async with acquire_connection() as conn:
        async with conn.transaction():
            user_id = await consume_password_reset_token(conn, raw_token=payload.token)
            if user_id is None:
                return error_response(
                    request,
                    status=409,
                    code="token_invalid_or_expired",
                    message="Reset token is invalid, expired, or already used.",
                )
            await conn.execute(
                "UPDATE identity_user SET password_hash = %s, updated_at = now() WHERE id = %s",
                (new_hash, user_id),
            )
            await revoke_all_user_sessions(conn, user_id=user_id)

    resp = HttpResponse(status=204)
    clear_session_cookie(resp)
    return resp


async def invitation_accept_view(request: HttpRequest) -> HttpResponse:
    """Accept an invitation token, bind membership, and issue an authenticated session."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    throttled = await check_auth_throttle(request, scope="invite_accept")
    if throttled is not None:
        return throttled

    payload, err = parse_json_body(request, InvitationAcceptPayload)
    if err is not None or payload is None:
        return err  # type: ignore[return-value]

    ip_addr, user_agent = extract_client_meta(request)
    prior_token = request.COOKIES.get(SESSION_COOKIE_NAME, "")
    pw_hash = await hash_password(payload.password)
    tx_error: HttpResponse | None = None

    async with acquire_connection() as conn:
        async with conn.transaction():
            consumed = await consume_invitation_token(conn, raw_token=payload.token)
            if consumed is None:
                return error_response(
                    request,
                    status=409,
                    code="token_invalid_or_expired",
                    message="Invitation token is invalid, expired, or already used.",
                )

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT id, email, full_name, password_hash, is_active, mfa_enabled
                    FROM identity_user
                    WHERE LOWER(email) = %s
                    """,
                    (consumed.email.lower(),),
                )
                existing_user = await cur.fetchone()

            if existing_user is not None:
                user_id, email, full_name, existing_hash, is_active, mfa_enabled = existing_user
                if not is_active:
                    tx_error = error_response(
                        request,
                        status=403,
                        code="account_inactive",
                        message="Account is inactive.",
                    )
                    raise psycopg.Rollback()
                if not await verify_password(payload.password, existing_hash):
                    tx_error = error_response(
                        request,
                        status=401,
                        code="invalid_credentials",
                        message="Existing account password verification failed.",
                    )
                    raise psycopg.Rollback()
            else:
                user_id = uuid.uuid4()
                email = consumed.email.lower()
                full_name = payload.full_name.strip()
                mfa_enabled = False
                await conn.execute(
                    """
                    INSERT INTO identity_user (
                        id, email, full_name, password_hash, is_active,
                        mfa_enabled, mfa_secret, last_org_id, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, true, false, '', %s, now(), now())
                    """,
                    (user_id, email, full_name, pw_hash, consumed.org_id),
                )

            await set_tenant_context(conn, org_id=consumed.org_id, actor_id=user_id)
            await conn.execute(
                """
                INSERT INTO tenancy_membership (
                    id, org_id, user_id, status, is_org_admin, version, created_at, updated_at
                )
                VALUES (%s, %s, %s, 'active', false, 1, now(), now())
                ON CONFLICT (org_id, user_id) DO UPDATE
                SET status = 'active', updated_at = now()
                """,
                (uuid.uuid4(), consumed.org_id, user_id),
            )

            if prior_token:
                await revoke_session_by_token(conn, prior_token)

            memberships = await list_user_memberships(conn, user_id)
            session_id, raw_session_token, expires_at = await create_session(
                conn,
                user_id=user_id,
                active_org_id=consumed.org_id,
                ip_address=ip_addr,
                user_agent=user_agent,
            )

    if tx_error is not None:
        return tx_error

    response = JsonResponse(
        {
            "user": UserSummaryDTO(
                id=user_id,
                email=email,
                full_name=full_name,
                mfa_enabled=mfa_enabled,
            ).model_dump(mode="json"),
            "memberships": [
                MembershipSummaryDTO(
                    membership_id=m.membership_id,
                    org_id=m.org_id,
                    org_slug=m.org_slug,
                    org_name=m.org_name,
                    status=m.status,
                    is_org_admin=m.is_org_admin,
                ).model_dump(mode="json")
                for m in memberships
            ],
            "active_org_id": str(consumed.org_id),
            "session_id": str(session_id),
            "expires_at": expires_at.isoformat(),
        },
        status=201,
    )
    set_session_cookie(response, raw_session_token, request)
    return response


async def mfa_setup_view(request: HttpRequest) -> HttpResponse:
    """Generate a new TOTP secret for MFA enrollment."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    secret = generate_totp_secret()
    return JsonResponse(
        {
            "secret": secret,
            "otpauth_uri": f"otpauth://totp/TeamHub:{session.email}?secret={secret}&issuer=TeamHub",
        },
        status=200,
    )


async def mfa_enable_view(request: HttpRequest) -> HttpResponse:
    """Verify a TOTP code and enable MFA on the user account."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, MfaEnablePayload)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    if not verify_totp_code(payload.secret, payload.code):
        return error_response(
            request,
            status=422,
            code="mfa_invalid_code",
            message="Invalid verification code.",
            field_errors={"code": ["Code is invalid or expired."]},
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            await conn.execute(
                """
                UPDATE identity_user
                SET mfa_enabled = true,
                    mfa_secret = %s,
                    updated_at = now()
                WHERE id = %s
                """,
                (payload.secret.strip().upper(), session.user_id),
            )
            new_token = await rotate_session(
                conn,
                session_id=session.session_id,
                mark_mfa_verified=True,
            )

    resp = JsonResponse({"mfa_enabled": True}, status=200)
    if new_token:
        set_session_cookie(resp, new_token, request)
    return resp


async def step_up_view(request: HttpRequest) -> HttpResponse:
    """Verify fresh TOTP code for privileged administration and financial actions."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    throttled = await check_auth_throttle(
        request, scope="step_up", identifier=str(session.user_id)
    )
    if throttled is not None:
        return throttled

    payload, body_err = parse_json_body(request, StepUpPayload)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

    async with acquire_connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT mfa_enabled, mfa_secret FROM identity_user WHERE id = %s",
                (session.user_id,),
            )
            row = await cur.fetchone()

    if row is None or not row[0] or not row[1]:
        return error_response(
            request,
            status=403,
            code="mfa_not_enrolled",
            message="MFA enrollment is required before step-up verification.",
        )

    if not verify_totp_code(row[1], payload.code):
        return error_response(
            request,
            status=403,
            code="mfa_invalid_code",
            message="Step-up verification code is invalid.",
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            new_token = await rotate_session(
                conn,
                session_id=session.session_id,
                mark_mfa_verified=True,
            )

    if new_token is None:
        resp = error_response(
            request, status=401, code="unauthenticated", message="Session expired."
        )
        clear_session_cookie(resp)
        return resp

    resp = JsonResponse({"step_up_verified": True}, status=200)
    set_session_cookie(resp, new_token, request)
    return resp


async def mfa_disable_view(request: HttpRequest) -> HttpResponse:
    """Disable MFA only after a fresh step-up verification."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )

    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if not has_fresh_step_up(session):
        return error_response(
            request,
            status=403,
            code="step_up_required",
            message="Fresh MFA step-up verification is required.",
        )

    async with acquire_connection() as conn:
        async with conn.transaction():
            await conn.execute(
                """
                UPDATE identity_user
                SET mfa_enabled = false,
                    mfa_secret = '',
                    updated_at = now()
                WHERE id = %s
                """,
                (session.user_id,),
            )
            await conn.execute(
                "UPDATE identity_session SET mfa_verified_at = NULL WHERE id = %s",
                (session.session_id,),
            )

    return JsonResponse({"mfa_enabled": False}, status=200)
