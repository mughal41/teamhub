"""Policy- and tenant-revision-scoped read cache backed by PostgreSQL epochs."""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from collections import OrderedDict
from typing import Any

from psycopg import AsyncConnection


class BoundedTenantCache:
    """In-memory bounded LRU+TTL cache keyed strictly by org, actor, and DB epochs."""

    def __init__(self, *, max_entries: int = 512, ttl_seconds: float = 30.0) -> None:
        self._max_entries = max_entries
        self._ttl_seconds = ttl_seconds
        self._entries: OrderedDict[str, tuple[float, Any]] = OrderedDict()

    def get(self, key: str) -> Any | None:
        """Return cached value if present and unexpired, else None."""
        now = time.monotonic()
        entry = self._entries.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if expires_at <= now:
            self._entries.pop(key, None)
            return None
        self._entries.move_to_end(key)
        return value

    def set(self, key: str, value: Any) -> None:
        """Store a value under key, evicting the oldest entry if full."""
        now = time.monotonic()
        self._entries[key] = (now + self._ttl_seconds, value)
        self._entries.move_to_end(key)
        while len(self._entries) > self._max_entries:
            self._entries.popitem(last=False)

    def clear(self) -> None:
        """Flush all entries (used in isolated tests)."""
        self._entries.clear()


scoped_read_cache = BoundedTenantCache()


def build_cache_key(
    *,
    namespace: str,
    org_id: uuid.UUID,
    actor_membership_id: uuid.UUID,
    auth_epoch: int,
    people_epoch: int,
    domain_epoch: int = 1,
    params: dict[str, Any] | None = None,
) -> str:
    """Build deterministic cache key binding org, actor, authorization epoch, and domain epoch."""
    payload = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]
    return (
        f"{namespace}:{org_id}:{actor_membership_id}:"
        f"a{auth_epoch}:p{people_epoch}:d{domain_epoch}:{digest}"
    )


async def get_tenant_epochs(conn: AsyncConnection, org_id: uuid.UUID) -> tuple[int, int]:
    """Read (auth_epoch, people_epoch) for org_id inside the current DB transaction."""
    await conn.execute(
        """
        INSERT INTO platform_tenant_epoch (
            org_id, auth_epoch, people_epoch, time_epoch, collab_epoch,
            hiring_epoch, reviews_epoch, updated_at
        )
        VALUES (%s, 1, 1, 1, 1, 1, 1, now())
        ON CONFLICT (org_id) DO NOTHING
        """,
        (org_id,),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT auth_epoch, people_epoch FROM platform_tenant_epoch WHERE org_id = %s",
            (org_id,),
        )
        row = await cur.fetchone()
    if row is None:
        return 1, 1
    return int(row[0]), int(row[1])


async def get_all_tenant_epochs(
    conn: AsyncConnection, org_id: uuid.UUID
) -> tuple[int, int, int, int]:
    """Read (auth_epoch, people_epoch, time_epoch, collab_epoch) for org_id."""
    await conn.execute(
        """
        INSERT INTO platform_tenant_epoch (
            org_id, auth_epoch, people_epoch, time_epoch, collab_epoch,
            hiring_epoch, reviews_epoch, updated_at
        )
        VALUES (%s, 1, 1, 1, 1, 1, 1, now())
        ON CONFLICT (org_id) DO NOTHING
        """,
        (org_id,),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT auth_epoch, people_epoch, time_epoch, collab_epoch
            FROM platform_tenant_epoch WHERE org_id = %s
            """,
            (org_id,),
        )
        row = await cur.fetchone()
    if row is None:
        return 1, 1, 1, 1
    return int(row[0]), int(row[1]), int(row[2]), int(row[3])


async def _bump_epoch_col(conn: AsyncConnection, org_id: uuid.UUID, col: str) -> int:
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            INSERT INTO platform_tenant_epoch (
                org_id, auth_epoch, people_epoch, time_epoch, collab_epoch,
                hiring_epoch, reviews_epoch, updated_at
            )
            VALUES (%s, 1, 1, 1, 1, 1, 1, now())
            ON CONFLICT (org_id) DO UPDATE
            SET {col} = platform_tenant_epoch.{col} + 1,
                updated_at = now()
            RETURNING {col}
            """,
            (org_id,),
        )
        row = await cur.fetchone()
    return int(row[0]) if row else 2


async def bump_auth_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment auth_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "auth_epoch")


async def bump_people_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment people_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "people_epoch")


async def bump_time_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment time_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "time_epoch")


async def bump_collab_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment collab_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "collab_epoch")


async def get_phase4_epochs(
    conn: AsyncConnection, org_id: uuid.UUID
) -> tuple[int, int, int, int]:
    """Read (auth_epoch, people_epoch, hiring_epoch, reviews_epoch) for org_id."""
    await conn.execute(
        """
        INSERT INTO platform_tenant_epoch (
            org_id, auth_epoch, people_epoch, time_epoch, collab_epoch,
            hiring_epoch, reviews_epoch, updated_at
        )
        VALUES (%s, 1, 1, 1, 1, 1, 1, now())
        ON CONFLICT (org_id) DO NOTHING
        """,
        (org_id,),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT auth_epoch, people_epoch, hiring_epoch, reviews_epoch
            FROM platform_tenant_epoch WHERE org_id = %s
            """,
            (org_id,),
        )
        row = await cur.fetchone()
    if row is None:
        return 1, 1, 1, 1
    return int(row[0]), int(row[1]), int(row[2]), int(row[3])


async def bump_hiring_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment hiring_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "hiring_epoch")


async def bump_reviews_epoch(conn: AsyncConnection, org_id: uuid.UUID) -> int:
    """Increment reviews_epoch atomically inside the active write transaction."""
    return await _bump_epoch_col(conn, org_id, "reviews_epoch")
