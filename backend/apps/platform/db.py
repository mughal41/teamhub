"""Async PostgreSQL connection pool management for TeamHub."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from django.conf import settings
from psycopg import AsyncConnection
from psycopg_pool import AsyncConnectionPool

_pools_by_key: dict[tuple[int, str], AsyncConnectionPool] = {}
_pool_locks: dict[int, asyncio.Lock] = {}


def _get_lock() -> asyncio.Lock:
    loop_id = id(asyncio.get_running_loop())
    lock = _pool_locks.get(loop_id)
    if lock is None:
        lock = asyncio.Lock()
        _pool_locks[loop_id] = lock
    return lock


def get_runtime_dsn() -> str:
    """Return the current runtime DSN (non-owner, no BYPASSRLS role)."""
    import os

    return os.environ.get("TEAMHUB_DATABASE_URL", settings.RUNTIME_DATABASE_URL)


async def get_pool(dsn: str | None = None) -> AsyncConnectionPool:
    """Acquire or initialize the async psycopg pool bound to the current event loop."""
    loop = asyncio.get_running_loop()
    resolved_dsn = dsn or get_runtime_dsn()
    key = (id(loop), resolved_dsn)

    existing = _pools_by_key.get(key)
    if existing is not None and not existing.closed:
        return existing

    async with _get_lock():
        existing = _pools_by_key.get(key)
        if existing is not None and not existing.closed:
            return existing

        pool = AsyncConnectionPool(
            conninfo=resolved_dsn,
            min_size=settings.DB_POOL_MIN_SIZE,
            max_size=settings.DB_POOL_MAX_SIZE,
            timeout=settings.DB_CONNECT_TIMEOUT,
            open=False,
            kwargs={"autocommit": False},
        )
        await pool.open(wait=True, timeout=settings.DB_CONNECT_TIMEOUT)
        _pools_by_key[key] = pool
        return pool


async def close_loop_pools() -> None:
    """Close any async pools created on the current event loop."""
    loop_id = id(asyncio.get_running_loop())
    keys = [k for k in _pools_by_key if k[0] == loop_id]
    for key in keys:
        pool = _pools_by_key.pop(key)
        if not pool.closed:
            await pool.close()
    _pool_locks.pop(loop_id, None)


@asynccontextmanager
async def acquire_connection(dsn: str | None = None) -> AsyncIterator[AsyncConnection]:
    """Acquire a pooled async connection for one bounded request or task."""
    pool = await get_pool(dsn=dsn)
    async with pool.connection(timeout=settings.DB_CONNECT_TIMEOUT) as conn:
        yield conn


async def set_tenant_context(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    actor_id: uuid.UUID | None = None,
) -> None:
    """Bind transaction-local RLS tenant and actor settings using parameterized set_config."""
    await conn.execute(
        "SELECT set_config('app.current_org_id', %s, true), "
        "set_config('app.current_actor_id', %s, true)",
        (str(org_id), str(actor_id) if actor_id is not None else ""),
    )


async def set_bootstrap_user_context(conn: AsyncConnection, *, user_id: uuid.UUID) -> None:
    """Bind transaction-local user ID for actor-bound membership lookup during auth."""
    await conn.execute(
        "SELECT set_config('app.bootstrap_user_id', %s, true)",
        (str(user_id),),
    )


async def set_bootstrap_invite_context(conn: AsyncConnection, *, invite_id: uuid.UUID) -> None:
    """Bind transaction-local invite ID for single-use invitation acceptance."""
    await conn.execute(
        "SELECT set_config('app.bootstrap_invite_id', %s, true)",
        (str(invite_id),),
    )


async def check_db_readiness(timeout_seconds: float | None = None) -> bool:
    """Verify PostgreSQL connectivity within a bounded timeout."""
    limit = timeout_seconds if timeout_seconds is not None else settings.DB_CONNECT_TIMEOUT

    async def _probe() -> bool:
        async with acquire_connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT 1")
                row = await cur.fetchone()
                return bool(row and row[0] == 1)

    try:
        return await asyncio.wait_for(_probe(), timeout=limit)
    except Exception:
        return False
