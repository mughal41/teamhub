"""Async HTTP handlers for Tasks, Calendar, Inbox, Notifications, and Role-Home Dashboard."""

from __future__ import annotations

import uuid

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.collaboration.schemas import (
    CreateCalendarEventRequest,
    CreateInboxThreadRequest,
    CreateTaskRequest,
    ReplyInboxThreadRequest,
    RsvpCalendarEventRequest,
    UpdateNotificationPreferenceRequest,
    UpdateTaskRequest,
)
from apps.collaboration.services import (
    create_inbox_thread,
    create_scoped_calendar_event,
    create_scoped_task,
    get_and_mark_thread_or_reply,
    list_scoped_calendar_events,
    list_scoped_inbox_threads,
    list_scoped_tasks,
    rsvp_calendar_event,
    update_scoped_task,
)
from apps.identity.api import authenticate_request
from apps.people.api import _domain_err, _parse_if_match
from apps.people.services import DomainError
from apps.platform.cache import bump_collab_epoch
from apps.platform.db import acquire_connection
from apps.platform.http import error_response, get_request_id, parse_json_body
from apps.tenancy.policies import load_effective_actor_context
from apps.timekeeping.projections import (
    get_scoped_leave_balances,
    list_scoped_attendance_days,
    list_scoped_corrections,
    list_scoped_leave_requests,
)


async def tasks_collection_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List or create scoped tasks."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    if request.method == "GET":
        status_filter = request.GET.get("status") or None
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
                    items = await list_scoped_tasks(conn, actor=actor, status_filter=status_filter)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, CreateTaskRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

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
                res = await create_scoped_task(
                    conn,
                    actor=actor,
                    user_id=session.user_id,
                    assignee_membership_id=payload.assignee_membership_id,
                    title=payload.title,
                    description=payload.description,
                    priority=payload.priority,
                    due_date=payload.due_date,
                    correlation_id=get_request_id(request),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def task_detail_view(
    request: HttpRequest, org_id: uuid.UUID, task_id: uuid.UUID
) -> HttpResponse:
    """Update a scoped task with If-Match."""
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

    payload, body_err = parse_json_body(request, UpdateTaskRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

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
                res = await update_scoped_task(
                    conn,
                    actor=actor,
                    task_id=task_id,
                    expected_version=expected_ver,
                    updates=payload.model_dump(exclude_unset=True),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=200)


async def calendar_events_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List or create scoped calendar events."""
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
                    items = await list_scoped_calendar_events(conn, actor=actor)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, CreateCalendarEventRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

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
                res = await create_scoped_calendar_event(
                    conn,
                    actor=actor,
                    title=payload.title,
                    event_kind=payload.event_kind,
                    visibility=payload.visibility,
                    team_id=payload.team_id,
                    starts_at=payload.starts_at,
                    ends_at=payload.ends_at,
                    timezone_name=payload.timezone,
                    location=payload.location,
                    description=payload.description,
                    participant_membership_ids=payload.participant_membership_ids,
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def calendar_event_rsvp_view(
    request: HttpRequest, org_id: uuid.UUID, event_id: uuid.UUID
) -> HttpResponse:
    """Participant RSVP update."""
    if request.method != "POST":
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    payload, body_err = parse_json_body(request, RsvpCalendarEventRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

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
                res = await rsvp_calendar_event(
                    conn, actor=actor, event_id=event_id, rsvp_status=payload.rsvp_status
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=200)


async def inbox_threads_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List or create scoped inbox threads."""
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
                    items = await list_scoped_inbox_threads(conn, actor=actor)
                except DomainError as exc:
                    return _domain_err(request, exc)
        return JsonResponse({"items": items, "next_cursor": None}, status=200)

    payload, body_err = parse_json_body(request, CreateInboxThreadRequest)
    if body_err is not None or payload is None:
        return body_err  # type: ignore[return-value]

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
                res = await create_inbox_thread(
                    conn,
                    actor=actor,
                    subject=payload.subject,
                    body=payload.body,
                    recipient_membership_ids=payload.recipient_membership_ids,
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201)


async def inbox_thread_detail_view(
    request: HttpRequest, org_id: uuid.UUID, thread_id: uuid.UUID
) -> HttpResponse:
    """Read messages or send a reply inside an authorized inbox thread."""
    if request.method not in {"GET", "POST"}:
        return error_response(
            request, status=405, code="method_not_allowed", message="Method not allowed."
        )
    session, err = await authenticate_request(request)
    if err is not None or session is None:
        return err  # type: ignore[return-value]

    reply_body: str | None = None
    if request.method == "POST":
        payload, body_err = parse_json_body(request, ReplyInboxThreadRequest)
        if body_err is not None or payload is None:
            return body_err  # type: ignore[return-value]
        reply_body = payload.body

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
                res = await get_and_mark_thread_or_reply(
                    conn,
                    actor=actor,
                    thread_id=thread_id,
                    reply_body=reply_body,
                    mark_read=(request.method == "GET"),
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=201 if reply_body is not None else 200)


async def inbox_thread_read_view(
    request: HttpRequest, org_id: uuid.UUID, thread_id: uuid.UUID
) -> HttpResponse:
    """Explicitly mark a thread read for the signed-in recipient only."""
    if request.method != "POST":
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
            try:
                res = await get_and_mark_thread_or_reply(
                    conn, actor=actor, thread_id=thread_id, mark_read=True
                )
            except DomainError as exc:
                return _domain_err(request, exc)
    return JsonResponse(res, status=200)


async def notification_preferences_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """Read or update the actor's own notification delivery preferences."""
    if request.method not in {"GET", "PATCH"}:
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
            await conn.execute(
                """
                INSERT INTO collab_notification_preference (
                    id, org_id, membership_id, frequency, email_leave, email_attendance,
                    email_documents, email_messages, in_app_enabled, push_consent,
                    version, updated_at
                )
                VALUES (%s, %s, %s, 'immediate', true, true, false, true, true, false, 1, now())
                ON CONFLICT (org_id, membership_id) DO NOTHING
                """,
                (uuid.uuid4(), org_id, actor.membership_id),
            )
            if request.method == "PATCH":
                expected_ver, ver_err = _parse_if_match(request)
                if ver_err is not None or expected_ver is None:
                    return ver_err  # type: ignore[return-value]
                payload, body_err = parse_json_body(
                    request, UpdateNotificationPreferenceRequest
                )
                if body_err is not None or payload is None:
                    return body_err  # type: ignore[return-value]

                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT version FROM collab_notification_preference "
                        "WHERE org_id = %s AND membership_id = %s FOR UPDATE",
                        (org_id, actor.membership_id),
                    )
                    cur_ver = int((await cur.fetchone())[0])  # type: ignore[index]
                if cur_ver != expected_ver:
                    return error_response(
                        request,
                        status=412,
                        code="precondition_failed",
                        message="Notification preference version mismatch.",
                    )
                updates = payload.model_dump(exclude_unset=True)
                sets = ["version = version + 1", "updated_at = now()"]
                params: list[object] = []
                for k, v in updates.items():
                    sets.append(f"{k} = %s")
                    params.append(v)
                params.extend([org_id, actor.membership_id])
                await conn.execute(
                    f"UPDATE collab_notification_preference SET {', '.join(sets)} "
                    "WHERE org_id = %s AND membership_id = %s",
                    params,
                )
                await bump_collab_epoch(conn, org_id)

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT frequency, email_leave, email_attendance, email_documents,
                           email_messages, in_app_enabled, push_consent, version
                    FROM collab_notification_preference
                    WHERE org_id = %s AND membership_id = %s
                    """,
                    (org_id, actor.membership_id),
                )
                row = await cur.fetchone()
    assert row is not None
    return JsonResponse(
        {
            "frequency": row[0],
            "email_leave": bool(row[1]),
            "email_attendance": bool(row[2]),
            "email_documents": bool(row[3]),
            "email_messages": bool(row[4]),
            "in_app_enabled": bool(row[5]),
            "push_consent": bool(row[6]),
            "version": int(row[7]),
        },
        status=200,
    )


async def notifications_collection_view(
    request: HttpRequest, org_id: uuid.UUID
) -> HttpResponse:
    """List minimal-metadata notifications strictly scoped to the signed-in recipient."""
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
                    SELECT id, category, title, summary, action_href, read_at, created_at
                    FROM collab_notification
                    WHERE org_id = %s AND recipient_membership_id = %s
                    ORDER BY created_at DESC
                    LIMIT 50
                    """,
                    (org_id, actor.membership_id),
                )
                rows = await cur.fetchall()
    items = [
        {
            "id": str(r[0]),
            "category": r[1],
            "title": r[2],
            "summary": r[3],
            "action_href": r[4],
            "unread": r[5] is None,
            "created_at": r[6].isoformat(),
        }
        for r in rows
    ]
    unread_count = sum(1 for i in items if i["unread"])
    return JsonResponse(
        {"items": items, "unread_count": unread_count, "next_cursor": None}, status=200
    )


async def notification_mark_read_view(
    request: HttpRequest, org_id: uuid.UUID, notif_id: uuid.UUID
) -> HttpResponse:
    """Mark a single notification read strictly for its recipient."""
    if request.method != "POST":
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
                    UPDATE collab_notification
                    SET read_at = COALESCE(read_at, now())
                    WHERE org_id = %s AND id = %s AND recipient_membership_id = %s
                    RETURNING id
                    """,
                    (org_id, notif_id, actor.membership_id),
                )
                row = await cur.fetchone()
            if row is None:
                return error_response(
                    request, status=404, code="not_found", message="Notification not found."
                )
            await bump_collab_epoch(conn, org_id)
    return JsonResponse({"id": str(notif_id), "unread": False}, status=200)


async def org_recipients_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """List active member names/IDs within org for task/calendar/inbox selectors."""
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
                    SELECT m.id, u.full_name, u.email
                    FROM tenancy_membership m
                    JOIN identity_user u ON u.id = m.user_id
                    WHERE m.org_id = %s AND m.status = 'active'
                    ORDER BY u.full_name ASC
                    """,
                    (org_id,),
                )
                rows = await cur.fetchall()
    return JsonResponse(
        {
            "items": [
                {
                    "membership_id": str(r[0]),
                    "full_name": r[1],
                    "email": r[2],
                    "is_self": r[0] == actor.membership_id,
                }
                for r in rows
            ],
            "next_cursor": None,
        },
        status=200,
    )


async def dashboard_summary_view(request: HttpRequest, org_id: uuid.UUID) -> HttpResponse:
    """Return capability-scoped role-home summary cards, queues, tasks, and events."""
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

            att_summary = None
            pending_corrections = []
            if actor.capabilities.get("attendance.read", "none") != "none":
                att_data = await list_scoped_attendance_days(conn, actor=actor, limit=10)
                att_summary = att_data["counts"]
                if actor.capabilities.get("attendance.review", "none") != "none":
                    corrs = await list_scoped_corrections(conn, actor=actor)
                    pending_corrections = [c for c in corrs if c["can_review"]][:10]

            leave_summary = None
            leave_balances = None
            pending_leaves = []
            if actor.capabilities.get("leave.read", "none") != "none":
                l_data = await list_scoped_leave_requests(conn, actor=actor, limit=25)
                leave_summary = l_data["counts"]
                leave_balances = await get_scoped_leave_balances(conn, actor=actor)
                if actor.capabilities.get("leave.review", "none") != "none":
                    pending_leaves = [r for r in l_data["items"] if r["can_review"]][:10]

            tasks = []
            events = []
            unread_threads = 0
            is_admin_only = bool(
                actor.capabilities.get("dashboard.admin.view")
                and actor.capabilities.get("attendance.read", "none") == "none"
            )
            if not is_admin_only:
                tasks = await list_scoped_tasks(conn, actor=actor, status_filter="open")
                events = (await list_scoped_calendar_events(conn, actor=actor))[:10]
                threads = await list_scoped_inbox_threads(conn, actor=actor)
                unread_threads = sum(1 for t in threads if t["unread"])

            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT COUNT(*) FROM collab_notification
                    WHERE org_id = %s AND recipient_membership_id = %s AND read_at IS NULL
                    """,
                    (org_id, actor.membership_id),
                )
                unread_notifications = int((await cur.fetchone())[0])  # type: ignore[index]

    return JsonResponse(
        {
            "attendance_summary": att_summary,
            "leave_summary": leave_summary,
            "leave_balances": leave_balances,
            "pending_leave_approvals": pending_leaves,
            "pending_correction_approvals": pending_corrections,
            "open_tasks": tasks[:10],
            "upcoming_events": events,
            "unread_threads": unread_threads,
            "unread_notifications": unread_notifications,
        },
        status=200,
    )
