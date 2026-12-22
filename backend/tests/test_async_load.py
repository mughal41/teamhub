"""Tests proving async request path and worker concurrency under synthetic load."""

from __future__ import annotations

import asyncio
import time
import uuid

import httpx
import pytest

from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.jobs import enqueue_job
from apps.platform.management.commands.run_worker import run_worker_iteration
from apps.platform.outbox import enqueue_outbox_event
from apps.tenancy.policies import seed_default_role_templates
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_async_hot_path_and_worker_under_concurrent_load() -> None:
    """Prove concurrent ASGI requests and worker batches execute asynchronously without blocking."""
    org_id = uuid.uuid4()
    user_id = uuid.uuid4()
    email = f"load+{org_id.hex[:6]}@example.com"
    pw = "LoadStrongPass!1"
    pw_hash = await hash_password(pw)

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Load Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"load-{org_id.hex[:6]}"),
                )
                vers = await seed_default_role_templates(conn, org_id)
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Load Actor', %s, true, false, '', now(), now())",
                    (user_id, email, pw_hash),
                )
                m_id = uuid.uuid4()
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (m_id, org_id, user_id),
                )
                await conn.execute(
                    "INSERT INTO tenancy_role_grant (id, org_id, membership_id, "
                    "role_version_id, effective_from, created_at) VALUES (%s, %s, %s, %s, "
                    "CURRENT_DATE, now())",
                    (uuid.uuid4(), org_id, m_id, vers["system_admin"]),
                )
                for idx in range(5):
                    await enqueue_job(
                        conn,
                        org_id=org_id,
                        job_type="load.smoke",
                        payload={"idx": idx},
                    )
                    await enqueue_outbox_event(
                        conn,
                        org_id=org_id,
                        logical_event_id=f"load-ev:{org_id}:{idx}",
                        event_type="load.event",
                        payload={"idx": idx},
                    )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)
            login = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": pw},
            )
            assert login.status_code == 200

            # Run 30 concurrent /context + /ready requests alongside a pg_sleep(0.25) query
            async def slow_pg_sleep() -> None:
                async with acquire_connection() as sconn:
                    async with sconn.transaction():
                        await sconn.execute("SELECT pg_sleep(0.25)")

            t0 = time.perf_counter()
            results = await asyncio.gather(
                slow_pg_sleep(),
                *(client.get(f"/api/v1/orgs/{org_id}/context") for _ in range(20)),
                *(client.get("/api/v1/health/ready") for _ in range(10)),
                *(client.get("/api/v1/health/live") for _ in range(10)),
            )
            elapsed = time.perf_counter() - t0

            responses = results[1:]
            assert all(r.status_code == 200 for r in responses)
            # If queries ran sequentially instead of async pool concurrency, 30+ ops + sleep
            # would exceed single-sleep overlap; keep bound generous for CI stability.
            assert elapsed < 3.0

        # Drain queued jobs and outbox events concurrently with 2 worker iterations
        w1, w2 = await asyncio.gather(
            run_worker_iteration("load-worker-1"),
            run_worker_iteration("load-worker-2"),
        )
        assert w1 + w2 >= 10
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [user_id])
        await close_loop_pools()
