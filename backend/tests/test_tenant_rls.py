"""DB-backed integration tests proving PostgreSQL RLS isolation across reused pool connections."""

from __future__ import annotations

import uuid

import psycopg
import pytest
from psycopg_pool import AsyncConnectionPool

from apps.platform.db import get_runtime_dsn, set_tenant_context
from tests.db_helpers import cleanup_test_tenants


@pytest.mark.asyncio
async def test_tenant_rls_isolation_across_reused_pool_connections() -> None:
    """Prove fail-closed RLS and zero cross-tenant leakage on a single-connection pool."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    dept_a = uuid.uuid4()
    dept_b = uuid.uuid4()

    pool = AsyncConnectionPool(
        conninfo=get_runtime_dsn(),
        min_size=1,
        max_size=1,
        open=False,
        kwargs={"autocommit": False},
    )
    await pool.open(wait=True)

    try:
        async with pool.connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'RLS Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'RLS Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"rls-a-{org_a.hex[:6]}", org_b, f"rls-b-{org_b.hex[:6]}"),
                )

            # Request 1: Org A context on backend PID P
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                async with conn.cursor() as cur:
                    await cur.execute("SELECT pg_backend_pid()")
                    pid_1 = (await cur.fetchone())[0]  # type: ignore[index]
                await conn.execute(
                    "INSERT INTO tenancy_department (id, org_id, name, code, "
                    "created_at, updated_at) VALUES (%s, %s, 'Alpha Dept', 'ALP', now(), now())",
                    (dept_a, org_a),
                )

        # Request 2: Same physical connection (max_size=1) WITHOUT tenant context -> fail closed
        async with pool.connection() as conn:
            async with conn.transaction():
                async with conn.cursor() as cur:
                    await cur.execute("SELECT pg_backend_pid()")
                    pid_2 = (await cur.fetchone())[0]  # type: ignore[index]
                    assert pid_2 == pid_1

                    await cur.execute("SELECT id FROM tenancy_department")
                    rows = await cur.fetchall()
                    assert rows == []

                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    async with conn.transaction():
                        await conn.execute(
                            "INSERT INTO tenancy_department (id, org_id, name, code, "
                            "created_at, updated_at) VALUES "
                            "(%s, %s, 'Sneaky', 'SNK', now(), now())",
                            (uuid.uuid4(), org_a),
                        )

        # Request 3: Same physical connection under Org B -> cannot see/modify/insert Org A rows
        async with pool.connection() as conn:
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_department (id, org_id, name, code, "
                    "created_at, updated_at) VALUES (%s, %s, 'Beta Dept', 'BET', now(), now())",
                    (dept_b, org_b),
                )
                async with conn.cursor() as cur:
                    await cur.execute("SELECT pg_backend_pid()")
                    pid_3 = (await cur.fetchone())[0]  # type: ignore[index]
                    assert pid_3 == pid_1

                    await cur.execute("SELECT id, org_id FROM tenancy_department")
                    visible = await cur.fetchall()
                    assert visible == [(dept_b, org_b)]

                    await cur.execute(
                        "UPDATE tenancy_department SET name = 'Tampered' WHERE id = %s",
                        (dept_a,),
                    )
                    assert cur.rowcount == 0

                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    async with conn.transaction():
                        await conn.execute(
                            "INSERT INTO tenancy_department (id, org_id, name, code, "
                            "created_at, updated_at) VALUES "
                            "(%s, %s, 'Cross Insert', 'CRS', now(), now())",
                            (uuid.uuid4(), org_a),
                        )
    finally:
        async with pool.connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], [])
        await pool.close()
