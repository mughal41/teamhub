"""Transactional idempotency reservations keyed by tenant, actor, command, and key."""

from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from psycopg import AsyncConnection


@dataclass(frozen=True, slots=True)
class IdempotencyResult:
    outcome: Literal["acquired", "replay", "mismatch", "in_progress"]
    record_id: uuid.UUID | None = None
    response_status: int | None = None
    response_body: dict[str, Any] | None = None


def compute_request_hash(payload: dict[str, Any]) -> str:
    """Hash canonical JSON representation of a command payload."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def reserve_idempotency(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    actor_membership_id: uuid.UUID,
    command_name: str,
    idempotency_key: str,
    request_hash: str,
    ttl_seconds: int = 86_400,
) -> IdempotencyResult:
    """Reserve an idempotency key within the active transaction or detect replay/conflict."""
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=ttl_seconds)
    new_id = uuid.uuid4()

    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO platform_idempotency_record (
                id, org_id, actor_membership_id, command_name, idempotency_key,
                request_hash, status, response_status, response_body, expires_at, created_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'in_progress', NULL, NULL, %s, %s)
            ON CONFLICT (org_id, actor_membership_id, command_name, idempotency_key)
            DO NOTHING
            RETURNING id
            """,
            (
                new_id,
                org_id,
                actor_membership_id,
                command_name,
                idempotency_key[:128],
                request_hash,
                expires_at,
                now,
            ),
        )
        inserted = await cur.fetchone()

    if inserted is not None:
        return IdempotencyResult(outcome="acquired", record_id=inserted[0])

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, request_hash, status, response_status, response_body
            FROM platform_idempotency_record
            WHERE org_id = %s
              AND actor_membership_id = %s
              AND command_name = %s
              AND idempotency_key = %s
            FOR UPDATE
            """,
            (org_id, actor_membership_id, command_name, idempotency_key[:128]),
        )
        row = await cur.fetchone()

    assert row is not None
    rec_id, existing_hash, status_val, resp_status, resp_body = row
    if existing_hash != request_hash:
        return IdempotencyResult(outcome="mismatch", record_id=rec_id)
    if status_val == "in_progress":
        return IdempotencyResult(outcome="in_progress", record_id=rec_id)
    return IdempotencyResult(
        outcome="replay",
        record_id=rec_id,
        response_status=resp_status,
        response_body=resp_body if isinstance(resp_body, dict) else {},
    )


async def complete_idempotency(
    conn: AsyncConnection,
    *,
    record_id: uuid.UUID,
    response_status: int,
    response_body: dict[str, Any],
) -> None:
    """Persist command response on the reserved idempotency record in the same commit."""
    await conn.execute(
        """
        UPDATE platform_idempotency_record
        SET status = 'completed',
            response_status = %s,
            response_body = %s::jsonb
        WHERE id = %s
        """,
        (response_status, json.dumps(response_body), record_id),
    )
