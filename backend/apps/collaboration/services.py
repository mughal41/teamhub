"""Transactional services for Tasks, Calendar, Inbox, Notifications, and Email Retries."""

from __future__ import annotations

import random
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from psycopg import AsyncConnection

from apps.collaboration.email_adapter import EmailDeliveryError, send_notification_email
from apps.people.services import DomainError
from apps.platform.audit import record_audit_event
from apps.platform.cache import bump_collab_epoch
from apps.tenancy.policies import ActorContext, authorize_action
from apps.timekeeping.services import _enqueue_in_app_notification, validate_timezone_name


def _ensure_business_collab_allowed(actor: ActorContext) -> None:
    """Block pure System Admin from business task/calendar/inbox surfaces per design policy."""
    if actor.capabilities.get("dashboard.admin.view") and not actor.capabilities.get(
        "attendance.read"
    ):
        raise DomainError(
            status=403,
            code="forbidden",
            message="System Admin role does not have access to business collaboration records.",
        )


async def list_scoped_tasks(
    conn: AsyncConnection, *, actor: ActorContext, status_filter: str | None = None
) -> list[dict[str, Any]]:
    """List tasks created by, assigned to, or within actor's authorized team/org scope."""
    _ensure_business_collab_allowed(actor)
    scope = actor.capabilities.get("attendance.read", "self")
    if scope == "org" or actor.capabilities.get("leave.review") == "org":
        vis_clause = "TRUE"
        vis_params: list[Any] = []
    elif scope == "team" and actor.team_ids:
        tids = list(actor.team_ids)
        vis_clause = (
            "(t.creator_membership_id = %s OR t.assignee_membership_id = %s OR t.team_id = ANY(%s))"
        )
        vis_params = [actor.membership_id, actor.membership_id, tids]
    elif scope == "assigned_juniors" and actor.junior_membership_ids:
        allowed = list(actor.junior_membership_ids | {actor.membership_id})
        vis_clause = "(t.creator_membership_id = %s OR t.assignee_membership_id = ANY(%s))"
        vis_params = [actor.membership_id, allowed]
    else:
        vis_clause = "(t.creator_membership_id = %s OR t.assignee_membership_id = %s)"
        vis_params = [actor.membership_id, actor.membership_id]

    clauses = ["t.org_id = %s", vis_clause]
    params: list[Any] = [actor.org_id, *vis_params]
    if status_filter:
        clauses.append("t.status = %s")
        params.append(status_filter)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                t.id, t.creator_membership_id, t.assignee_membership_id,
                COALESCE(au.full_name, 'Member'), t.title, t.description,
                t.priority, t.status, t.due_date, t.version, t.created_at
            FROM collab_task t
            JOIN tenancy_membership am ON am.org_id = t.org_id AND am.id = t.assignee_membership_id
            JOIN identity_user au ON au.id = am.user_id
            WHERE {' AND '.join(clauses)}
            ORDER BY CASE WHEN t.status = 'open' THEN 0 ELSE 1 END,
                     t.due_date ASC NULLS LAST, t.created_at DESC
            LIMIT 100
            """,
            params,
        )
        rows = await cur.fetchall()
    return [
        {
            "id": str(r[0]),
            "creator_membership_id": str(r[1]),
            "assignee_membership_id": str(r[2]),
            "assignee_name": r[3],
            "title": r[4],
            "description": r[5],
            "priority": r[6],
            "status": r[7],
            "due_date": r[8].isoformat() if r[8] else None,
            "version": int(r[9]),
            "created_at": r[10].isoformat(),
            "is_mine": r[2] == actor.membership_id,
        }
        for r in rows
    ]


async def create_scoped_task(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    assignee_membership_id: uuid.UUID | None,
    title: str,
    description: str,
    priority: str,
    due_date: date | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Create a task after validating assignee membership belongs to org and scope."""
    _ensure_business_collab_allowed(actor)
    target_mid = assignee_membership_id or actor.membership_id
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT m.status, COALESCE((
                SELECT ta.team_id FROM tenancy_team_assignment ta
                WHERE ta.org_id = m.org_id AND ta.membership_id = m.id AND ta.is_primary = true
                  AND ta.effective_to IS NULL LIMIT 1
            ), NULL)
            FROM tenancy_membership m
            WHERE m.org_id = %s AND m.id = %s
            """,
            (actor.org_id, target_mid),
        )
        mrow = await cur.fetchone()
    if mrow is None or mrow[0] != "active":
        raise DomainError(
            status=404, code="not_found", message="Assignee membership not found in organization."
        )
    target_team_id = mrow[1]

    if target_mid != actor.membership_id:
        can_assign_other = (
            actor.capabilities.get("attendance.review") == "org"
            or actor.capabilities.get("leave.review") == "org"
            or (
                authorize_action(
                    actor,
                    "attendance.read",
                    subject_membership_id=target_mid,
                    subject_team_ids=frozenset([target_team_id]) if target_team_id else (),
                )
            )
        )
        if not can_assign_other:
            raise DomainError(
                status=403,
                code="forbidden",
                message="You cannot assign tasks outside your authorized team/reporting scope.",
            )

    task_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO collab_task (
            id, org_id, creator_membership_id, assignee_membership_id, team_id,
            title, description, priority, status, due_date, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'open', %s, 1, now(), now())
        """,
        (
            task_id,
            actor.org_id,
            actor.membership_id,
            target_mid,
            target_team_id,
            title,
            description,
            priority,
            due_date,
        ),
    )
    if target_mid != actor.membership_id:
        await _enqueue_in_app_notification(
            conn,
            org_id=actor.org_id,
            recipient_membership_id=target_mid,
            category="tasks",
            title="New task assigned",
            summary=f"You have a new task: {title[:100]}",
            action_href="/",
            logical_event_id=f"task-assigned:{task_id}",
        )
    await bump_collab_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="attendance.read",
        action="task.created",
        resource_type="task",
        resource_id=str(task_id),
        correlation_id=correlation_id,
        safe_changes={"assignee_membership_id": str(target_mid), "priority": priority},
    )
    return {
        "id": str(task_id),
        "title": title,
        "status": "open",
        "priority": priority,
        "due_date": due_date.isoformat() if due_date else None,
        "version": 1,
    }


async def update_scoped_task(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    task_id: uuid.UUID,
    expected_version: int,
    updates: dict[str, Any],
) -> dict[str, Any]:
    """Update task title/status/priority with If-Match optimistic concurrency."""
    _ensure_business_collab_allowed(actor)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT creator_membership_id, assignee_membership_id, team_id, status, version
            FROM collab_task
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, task_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Task not found.")
    creator_m, assignee_m, team_id, _cur_status, cur_ver = row
    can_touch = (
        actor.membership_id in {creator_m, assignee_m}
        or actor.capabilities.get("attendance.review") == "org"
        or (
            team_id is not None
            and team_id in actor.team_ids
            and actor.capabilities.get("leave.review") == "team"
        )
    )
    if not can_touch:
        raise DomainError(status=404, code="not_found", message="Task not found.")
    if int(cur_ver) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Task version conflict: expected {cur_ver}, got {expected_version}.",
        )

    sets = ["version = version + 1", "updated_at = now()"]
    params: list[Any] = []
    for k in ("title", "description", "priority", "due_date"):
        if k in updates and updates[k] is not None:
            sets.append(f"{k} = %s")
            params.append(updates[k])
    if "status" in updates and updates["status"] is not None:
        sets.append("status = %s")
        params.append(updates["status"])
        if updates["status"] == "completed":
            sets.append("completed_at = now()")
        else:
            sets.append("completed_at = NULL")
    params.extend([actor.org_id, task_id])
    await conn.execute(
        f"UPDATE collab_task SET {', '.join(sets)} WHERE org_id = %s AND id = %s",
        params,
    )
    await bump_collab_epoch(conn, actor.org_id)
    return {"id": str(task_id), "version": int(cur_ver) + 1}


async def list_scoped_calendar_events(
    conn: AsyncConnection, *, actor: ActorContext
) -> list[dict[str, Any]]:
    """Return calendar events visible to actor based on participation, team, or org visibility."""
    _ensure_business_collab_allowed(actor)
    team_ids = list(actor.team_ids) or [uuid.UUID(int=0)]
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT DISTINCT
                e.id, e.creator_membership_id, e.team_id, e.title, e.event_kind,
                e.visibility, e.starts_at, e.ends_at, e.timezone, e.location,
                e.description, e.status, e.version,
                COALESCE((
                    SELECT ep.rsvp_status FROM collab_event_participant ep
                    WHERE ep.org_id = e.org_id AND ep.event_id = e.id AND ep.membership_id = %s
                ), 'none')
            FROM collab_calendar_event e
            WHERE e.org_id = %s
              AND e.status = 'scheduled'
              AND (
                  e.creator_membership_id = %s
                  OR e.visibility = 'org'
                  OR (e.visibility = 'team' AND e.team_id = ANY(%s))
                  OR EXISTS (
                      SELECT 1 FROM collab_event_participant ep2
                      WHERE ep2.org_id = e.org_id AND ep2.event_id = e.id AND ep2.membership_id = %s
                  )
              )
            ORDER BY e.starts_at ASC
            LIMIT 100
            """,
            (actor.membership_id, actor.org_id, actor.membership_id, team_ids, actor.membership_id),
        )
        rows = await cur.fetchall()
    return [
        {
            "id": str(r[0]),
            "creator_membership_id": str(r[1]),
            "team_id": str(r[2]) if r[2] else None,
            "title": r[3],
            "event_kind": r[4],
            "visibility": r[5],
            "starts_at": r[6].isoformat(),
            "ends_at": r[7].isoformat(),
            "timezone": r[8],
            "location": r[9],
            "description": r[10],
            "status": r[11],
            "version": int(r[12]),
            "my_rsvp": r[13],
        }
        for r in rows
    ]


async def create_scoped_calendar_event(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    title: str,
    event_kind: str,
    visibility: str,
    team_id: uuid.UUID | None,
    starts_at: datetime,
    ends_at: datetime,
    timezone_name: str,
    location: str,
    description: str,
    participant_membership_ids: list[uuid.UUID],
) -> dict[str, Any]:
    """Create a calendar event with explicit participant scoping."""
    _ensure_business_collab_allowed(actor)
    validate_timezone_name(timezone_name)
    if ends_at <= starts_at:
        raise DomainError(
            status=422, code="validation_error", message="ends_at must be after starts_at."
        )
    if visibility == "org" and actor.capabilities.get("leave.review") != "org":
        raise DomainError(
            status=403,
            code="forbidden",
            message="Only org HR managers can publish company-wide calendar events.",
        )

    event_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO collab_calendar_event (
            id, org_id, creator_membership_id, team_id, title, event_kind, visibility,
            starts_at, ends_at, timezone, location, description, status, version,
            created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'scheduled', 1, now(), now())
        """,
        (
            event_id,
            actor.org_id,
            actor.membership_id,
            team_id,
            title,
            event_kind,
            visibility,
            starts_at,
            ends_at,
            timezone_name,
            location,
            description,
        ),
    )

    unique_participants = set(participant_membership_ids) | {actor.membership_id}
    if unique_participants:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM tenancy_membership "
                "WHERE org_id = %s AND id = ANY(%s) AND status = 'active'",
                (actor.org_id, list(unique_participants)),
            )
            valid_ids = {r[0] for r in await cur.fetchall()}
        if not valid_ids.issuperset(set(participant_membership_ids)):
            raise DomainError(
                status=422,
                code="invalid_participant",
                message="One or more participants are not active members of this organization.",
            )
        for mid in unique_participants:
            rsvp = "accepted" if mid == actor.membership_id else "invited"
            await conn.execute(
                """
                INSERT INTO collab_event_participant (
                    id, org_id, event_id, membership_id, rsvp_status, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, now())
                ON CONFLICT (org_id, event_id, membership_id) DO NOTHING
                """,
                (uuid.uuid4(), actor.org_id, event_id, mid, rsvp),
            )
    await bump_collab_epoch(conn, actor.org_id)
    return {"id": str(event_id), "title": title, "visibility": visibility, "version": 1}


async def rsvp_calendar_event(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    event_id: uuid.UUID,
    rsvp_status: str,
) -> dict[str, Any]:
    """Update only the signed-in actor's own RSVP row on an invited/visible event."""
    _ensure_business_collab_allowed(actor)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE collab_event_participant
            SET rsvp_status = %s, updated_at = now()
            WHERE org_id = %s AND event_id = %s AND membership_id = %s
            RETURNING id
            """,
            (rsvp_status, actor.org_id, event_id, actor.membership_id),
        )
        updated = await cur.fetchone()
    if updated is None:
        raise DomainError(
            status=404, code="not_found", message="Event participant invite not found."
        )
    await bump_collab_epoch(conn, actor.org_id)
    return {"event_id": str(event_id), "rsvp_status": rsvp_status}


async def list_scoped_inbox_threads(
    conn: AsyncConnection, *, actor: ActorContext
) -> list[dict[str, Any]]:
    """List inbox threads scoped strictly to recipients with actor-specific read_at."""
    _ensure_business_collab_allowed(actor)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                t.id, t.subject, t.last_message_at,
                rec.read_at, rec.archived, rec.starred,
                (
                    SELECT m.body FROM collab_inbox_message m
                    WHERE m.org_id = t.org_id AND m.thread_id = t.id
                    ORDER BY m.created_at DESC LIMIT 1
                ),
                (
                    SELECT COUNT(*) FROM collab_inbox_message m2
                    WHERE m2.org_id = t.org_id AND m2.thread_id = t.id
                )
            FROM collab_inbox_thread t
            JOIN collab_inbox_recipient rec
              ON rec.org_id = t.org_id AND rec.thread_id = t.id AND rec.membership_id = %s
            WHERE t.org_id = %s AND rec.archived = false
            ORDER BY t.last_message_at DESC
            LIMIT 50
            """,
            (actor.membership_id, actor.org_id),
        )
        rows = await cur.fetchall()
    return [
        {
            "id": str(r[0]),
            "subject": r[1],
            "last_message_at": r[2].isoformat(),
            "unread": r[3] is None,
            "read_at": r[3].isoformat() if r[3] else None,
            "archived": bool(r[4]),
            "starred": bool(r[5]),
            "latest_snippet": str(r[6] or "")[:120],
            "message_count": int(r[7]),
        }
        for r in rows
    ]


async def create_inbox_thread(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    subject: str,
    body: str,
    recipient_membership_ids: list[uuid.UUID],
) -> dict[str, Any]:
    """Create a thread and set per-recipient read states (read immediately only for sender)."""
    _ensure_business_collab_allowed(actor)
    all_members = set(recipient_membership_ids) | {actor.membership_id}
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT id FROM tenancy_membership "
            "WHERE org_id = %s AND id = ANY(%s) AND status = 'active'",
            (actor.org_id, list(all_members)),
        )
        valid = {r[0] for r in await cur.fetchall()}
    if not valid.issuperset(set(recipient_membership_ids)):
        raise DomainError(
            status=422,
            code="invalid_recipient",
            message="One or more recipients are not active members of this organization.",
        )

    thread_id = uuid.uuid4()
    msg_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO collab_inbox_thread (
            id, org_id, creator_membership_id, subject, last_message_at, created_at
        )
        VALUES (%s, %s, %s, %s, now(), now())
        """,
        (thread_id, actor.org_id, actor.membership_id, subject),
    )
    await conn.execute(
        """
        INSERT INTO collab_inbox_message (
            id, org_id, thread_id, sender_membership_id, body, created_at
        )
        VALUES (%s, %s, %s, %s, %s, now())
        """,
        (msg_id, actor.org_id, thread_id, actor.membership_id, body),
    )
    for mid in all_members:
        is_sender = mid == actor.membership_id
        await conn.execute(
            """
            INSERT INTO collab_inbox_recipient (
                id, org_id, thread_id, membership_id, read_at, archived, starred, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, false, false, now())
            """,
            (uuid.uuid4(), actor.org_id, thread_id, mid, datetime.now(UTC) if is_sender else None),
        )
        if not is_sender:
            await _enqueue_in_app_notification(
                conn,
                org_id=actor.org_id,
                recipient_membership_id=mid,
                category="messages",
                title="New inbox message",
                summary=f"Thread: {subject[:80]}",
                action_href="/inbox",
                logical_event_id=f"inbox-msg:{msg_id}",
            )
    await bump_collab_epoch(conn, actor.org_id)
    return {"id": str(thread_id), "subject": subject, "message_id": str(msg_id)}


async def get_and_mark_thread_or_reply(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    thread_id: uuid.UUID,
    reply_body: str | None = None,
    mark_read: bool = False,
) -> dict[str, Any]:
    """Verify recipient membership on thread, return messages, mark own read_at, or append reply."""
    _ensure_business_collab_allowed(actor)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT t.id, t.subject, rec.read_at
            FROM collab_inbox_thread t
            JOIN collab_inbox_recipient rec
              ON rec.org_id = t.org_id AND rec.thread_id = t.id AND rec.membership_id = %s
            WHERE t.org_id = %s AND t.id = %s
            """,
            (actor.membership_id, actor.org_id, thread_id),
        )
        trow = await cur.fetchone()
    if trow is None:
        raise DomainError(status=404, code="not_found", message="Inbox thread not found.")

    if reply_body is not None:
        msg_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO collab_inbox_message (
                id, org_id, thread_id, sender_membership_id, body, created_at
            )
            VALUES (%s, %s, %s, %s, %s, now())
            """,
            (msg_id, actor.org_id, thread_id, actor.membership_id, reply_body),
        )
        await conn.execute(
            "UPDATE collab_inbox_thread SET last_message_at = now() WHERE org_id = %s AND id = %s",
            (actor.org_id, thread_id),
        )
        await conn.execute(
            """
            UPDATE collab_inbox_recipient
            SET read_at = CASE WHEN membership_id = %s THEN now() ELSE NULL END,
                updated_at = now()
            WHERE org_id = %s AND thread_id = %s
            """,
            (actor.membership_id, actor.org_id, thread_id),
        )
        await bump_collab_epoch(conn, actor.org_id)
    elif mark_read:
        await conn.execute(
            """
            UPDATE collab_inbox_recipient
            SET read_at = COALESCE(read_at, now()), updated_at = now()
            WHERE org_id = %s AND thread_id = %s AND membership_id = %s
            """,
            (actor.org_id, thread_id, actor.membership_id),
        )
        await bump_collab_epoch(conn, actor.org_id)

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT m.id, m.sender_membership_id, u.full_name, m.body, m.created_at
            FROM collab_inbox_message m
            JOIN tenancy_membership mem ON mem.org_id = m.org_id AND mem.id = m.sender_membership_id
            JOIN identity_user u ON u.id = mem.user_id
            WHERE m.org_id = %s AND m.thread_id = %s
            ORDER BY m.created_at ASC
            """,
            (actor.org_id, thread_id),
        )
        msgs = await cur.fetchall()
        await cur.execute(
            """
            SELECT membership_id, read_at
            FROM collab_inbox_recipient
            WHERE org_id = %s AND thread_id = %s
            """,
            (actor.org_id, thread_id),
        )
        receipts = await cur.fetchall()

    my_read_at = next((rc[1] for rc in receipts if rc[0] == actor.membership_id), None)
    return {
        "id": str(trow[0]),
        "subject": trow[1],
        "unread": my_read_at is None,
        "read_at": my_read_at.isoformat() if my_read_at else None,
        "messages": [
            {
                "id": str(m[0]),
                "sender_membership_id": str(m[1]),
                "sender_name": m[2],
                "is_self": m[1] == actor.membership_id,
                "body": m[3],
                "created_at": m[4].isoformat(),
            }
            for m in msgs
        ],
        "receipts": [
            {
                "membership_id": str(rc[0]),
                "read_at": rc[1].isoformat() if rc[1] else None,
            }
            for rc in receipts
        ],
    }


async def process_pending_email_deliveries(conn: AsyncConnection, *, org_id: uuid.UUID) -> int:
    """Process due email delivery attempts with jittered backoff and dead-letter capping."""
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT da.id, da.recipient_email, da.attempt_count, n.title, n.summary, n.action_href
            FROM collab_delivery_attempt da
            JOIN collab_notification n ON n.org_id = da.org_id AND n.id = da.notification_id
            WHERE da.org_id = %s
              AND da.status = 'pending'
              AND (da.next_retry_at IS NULL OR da.next_retry_at <= %s)
            ORDER BY da.created_at ASC
            FOR UPDATE OF da SKIP LOCKED
            LIMIT 20
            """,
            (org_id, now),
        )
        rows = await cur.fetchall()

    processed = 0
    for att_id, to_email, attempt_count, title, summary, href in rows:
        processed += 1
        next_attempt = int(attempt_count) + 1
        try:
            await send_notification_email(
                to_email=to_email,
                subject=f"[TeamHub] {title}",
                body_text=f"{summary}\nOpen in TeamHub: {href}",
            )
            await conn.execute(
                """
                UPDATE collab_delivery_attempt
                SET status = 'sent', attempt_count = %s, last_error = '',
                    delivered_at = now(), updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (next_attempt, org_id, att_id),
            )
        except EmailDeliveryError as exc:
            if next_attempt >= 3:
                await conn.execute(
                    """
                    UPDATE collab_delivery_attempt
                    SET status = 'dead_letter', attempt_count = %s,
                        last_error = %s, updated_at = now()
                    WHERE org_id = %s AND id = %s
                    """,
                    (next_attempt, str(exc)[:300], org_id, att_id),
                )
            else:
                backoff = (2**next_attempt) + random.uniform(0.1, 0.9)
                retry_at = now + timedelta(seconds=backoff)
                await conn.execute(
                    """
                    UPDATE collab_delivery_attempt
                    SET status = 'pending', attempt_count = %s, last_error = %s,
                        next_retry_at = %s, updated_at = now()
                    WHERE org_id = %s AND id = %s
                    """,
                    (next_attempt, str(exc)[:300], retry_at, org_id, att_id),
                )
    return processed
