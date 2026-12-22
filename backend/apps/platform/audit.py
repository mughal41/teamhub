"""Append-only audit event persistence and redacted administrative projection."""

from __future__ import annotations

import base64
import json
import uuid
from datetime import datetime
from typing import Any

from psycopg import AsyncConnection

_SENSITIVE_FRAGMENTS: tuple[str, ...] = (
    "password",
    "secret",
    "token",
    "bank",
    "iban",
    "tax",
    "ssn",
    "salary",
    "compensation",
    "medical",
    "diagnosis",
    "mfa",
    "cookie",
    "authorization",
)


def redact_safe_changes(value: Any) -> Any:
    """Recursively redact sensitive keys before audit persistence or projection."""
    if isinstance(value, dict):
        redacted: dict[str, Any] = {}
        for key, item in value.items():
            key_lower = str(key).lower()
            if any(frag in key_lower for frag in _SENSITIVE_FRAGMENTS):
                redacted[str(key)] = "[REDACTED]"
            else:
                redacted[str(key)] = redact_safe_changes(item)
        return redacted
    if isinstance(value, list):
        return [redact_safe_changes(entry) for entry in value]
    return value


async def record_audit_event(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    classification: str,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    effective_capability: str,
    action: str,
    resource_type: str,
    resource_id: str,
    correlation_id: str = "",
    safe_changes: dict[str, Any] | None = None,
) -> uuid.UUID:
    """Persist an append-only redacted audit event inside the current transaction."""
    event_id = uuid.uuid4()
    cleaned = redact_safe_changes(safe_changes or {})
    await conn.execute(
        """
        INSERT INTO platform_audit_event (
            id, org_id, classification, actor_user_id, actor_membership_id,
            effective_capability, action, resource_type, resource_id,
            correlation_id, safe_changes, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, now())
        """,
        (
            event_id,
            org_id,
            classification,
            actor_user_id,
            actor_membership_id,
            effective_capability,
            action,
            resource_type,
            resource_id,
            correlation_id[:64],
            json.dumps(cleaned),
        ),
    )
    return event_id


def _encode_cursor(created_at: datetime, event_id: uuid.UUID) -> str:
    raw = json.dumps({"ts": created_at.isoformat(), "id": str(event_id)})
    return base64.urlsafe_b64encode(raw.encode("utf-8")).decode("ascii")


def _decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID] | None:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode("ascii")).decode("utf-8")
        data = json.loads(raw)
        return datetime.fromisoformat(data["ts"]), uuid.UUID(data["id"])
    except Exception:
        return None


async def list_admin_audit_events(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    limit: int = 50,
    cursor: str | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """Fetch redacted admin/security audit events using bounded keyset pagination."""
    bounded_limit = max(1, min(limit, 100))
    parsed_cursor = _decode_cursor(cursor) if cursor else None

    async with conn.cursor() as cur:
        if parsed_cursor is not None:
            cursor_ts, cursor_id = parsed_cursor
            await cur.execute(
                """
                SELECT
                    id, classification, actor_user_id, actor_membership_id,
                    effective_capability, action, resource_type, resource_id,
                    correlation_id, safe_changes, created_at
                FROM platform_audit_event
                WHERE org_id = %s
                  AND classification IN ('admin', 'security')
                  AND (created_at, id) < (%s, %s)
                ORDER BY created_at DESC, id DESC
                LIMIT %s
                """,
                (org_id, cursor_ts, cursor_id, bounded_limit + 1),
            )
        else:
            await cur.execute(
                """
                SELECT
                    id, classification, actor_user_id, actor_membership_id,
                    effective_capability, action, resource_type, resource_id,
                    correlation_id, safe_changes, created_at
                FROM platform_audit_event
                WHERE org_id = %s
                  AND classification IN ('admin', 'security')
                ORDER BY created_at DESC, id DESC
                LIMIT %s
                """,
                (org_id, bounded_limit + 1),
            )
        rows = await cur.fetchall()

    has_more = len(rows) > bounded_limit
    page_rows = rows[:bounded_limit]
    items = [
        {
            "id": str(r[0]),
            "classification": r[1],
            "actor_user_id": str(r[2]) if r[2] else None,
            "actor_membership_id": str(r[3]) if r[3] else None,
            "effective_capability": r[4],
            "action": r[5],
            "resource_type": r[6],
            "resource_id": r[7],
            "correlation_id": r[8],
            "safe_changes": redact_safe_changes(r[9] or {}),
            "created_at": r[10].isoformat(),
        }
        for r in page_rows
    ]
    next_cursor = _encode_cursor(page_rows[-1][10], page_rows[-1][0]) if has_more else None
    return items, next_cursor
