"""Transactional outbox persistence and idempotent dispatch."""

from __future__ import annotations

import json
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from psycopg import AsyncConnection

from apps.platform.db import set_tenant_context

OutboxHandler = Callable[[uuid.UUID, str, str, dict[str, Any]], Awaitable[None]]


async def enqueue_outbox_event(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    logical_event_id: str,
    event_type: str,
    payload: dict[str, Any],
) -> uuid.UUID | None:
    """Insert an outbox event idempotently within the active tenant transaction."""
    await set_tenant_context(conn, org_id=org_id)
    event_id = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO platform_outbox_event (
                id, org_id, logical_event_id, event_type, payload,
                status, attempt_count, dispatched_at, created_at
            )
            VALUES (%s, %s, %s, %s, %s::jsonb, 'pending', 0, NULL, now())
            ON CONFLICT (org_id, logical_event_id) DO NOTHING
            RETURNING id
            """,
            (event_id, org_id, logical_event_id[:128], event_type[:100], json.dumps(payload)),
        )
        row = await cur.fetchone()
    return row[0] if row is not None else None


async def dispatch_org_outbox(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    handler: OutboxHandler,
    batch_size: int = 50,
) -> int:
    """Dispatch pending outbox events for one tenant, deduplicating by logical_event_id."""
    dispatched = 0
    async with conn.transaction():
        await set_tenant_context(conn, org_id=org_id)
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id, logical_event_id, event_type, payload
                FROM platform_outbox_event
                WHERE org_id = %s AND status = 'pending'
                ORDER BY created_at ASC
                LIMIT %s
                FOR UPDATE SKIP LOCKED
                """,
                (org_id, batch_size),
            )
            rows = await cur.fetchall()

        now = datetime.now(UTC)
        for ev_id, logical_id, ev_type, payload_raw in rows:
            payload = (
                payload_raw
                if isinstance(payload_raw, dict)
                else json.loads(payload_raw or "{}")
            )
            await handler(org_id, logical_id, ev_type, payload)
            await conn.execute(
                """
                UPDATE platform_outbox_event
                SET status = 'dispatched',
                    attempt_count = attempt_count + 1,
                    dispatched_at = %s
                WHERE org_id = %s AND id = %s
                """,
                (now, org_id, ev_id),
            )
            dispatched += 1
    return dispatched
