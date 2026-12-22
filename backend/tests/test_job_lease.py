"""DB-backed integration tests for durable job leases, retries, and stale-owner fencing."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import pytest

from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.jobs import (
    claim_next_jobs,
    complete_job,
    enqueue_job,
    fail_job,
    renew_job_lease,
    replay_failed_job,
)
from tests.db_helpers import cleanup_test_tenants


@pytest.mark.asyncio
async def test_job_lease_skip_locked_fencing_and_dead_letter_replay() -> None:
    """Verify SKIP LOCKED, lease expiry reclamation, stale-owner fencing, and replay."""
    org_id = uuid.uuid4()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Jobs Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"jobs-{org_id.hex[:6]}"),
                )
                job_id = await enqueue_job(
                    conn,
                    org_id=org_id,
                    job_type="export.csv",
                    payload={"scope": "admin"},
                    max_attempts=2,
                )

            # Worker A and Worker B race concurrently on separate pooled connections
            async with acquire_connection() as conn_a, acquire_connection() as conn_b:
                claimed_a, claimed_b = await asyncio.gather(
                    claim_next_jobs(conn_a, worker_id="worker-a", batch_size=50, lease_seconds=1),
                    claim_next_jobs(conn_b, worker_id="worker-b", batch_size=50, lease_seconds=1),
                )
            mine_a = [j for j in claimed_a if j.org_id == org_id]
            mine_b = [j for j in claimed_b if j.org_id == org_id]
            assert len(mine_a) + len(mine_b) == 1
            first_claim = mine_a[0] if mine_a else mine_b[0]
            first_owner = "worker-a" if mine_a else "worker-b"
            second_owner = "worker-b" if first_owner == "worker-a" else "worker-a"
            assert first_claim.job_id == job_id
            assert first_claim.attempt_count == 1

            # Renew succeeds for active owner
            renewed = await renew_job_lease(
                conn,
                org_id=org_id,
                job_id=job_id,
                worker_id=first_owner,
                lease_token=first_claim.lease_token,
                lease_seconds=30,
            )
            assert renewed is True

            # Force lease expiration to simulate worker stall, then Worker 2 reclaims
            past = datetime.now(UTC) - timedelta(seconds=5)
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "UPDATE platform_job SET lease_expires_at = %s WHERE id = %s",
                    (past, job_id),
                )
                await conn.execute(
                    "UPDATE platform_job_dispatch SET lease_expires_at = %s WHERE job_id = %s",
                    (past, job_id),
                )

            reclaimed_all = await claim_next_jobs(
                conn, worker_id=second_owner, batch_size=50, lease_seconds=30
            )
            reclaimed = [j for j in reclaimed_all if j.org_id == org_id]
            assert len(reclaimed) == 1
            second_claim = reclaimed[0]
            assert second_claim.attempt_count == 2
            assert second_claim.lease_token != first_claim.lease_token

            # Stale owner (first_owner with old lease_token) MUST be fenced out on renew/complete
            stale_renew = await renew_job_lease(
                conn,
                org_id=org_id,
                job_id=job_id,
                worker_id=first_owner,
                lease_token=first_claim.lease_token,
            )
            stale_complete = await complete_job(
                conn,
                org_id=org_id,
                job_id=job_id,
                worker_id=first_owner,
                lease_token=first_claim.lease_token,
            )
            assert stale_renew is False
            assert stale_complete is False

            # Current owner failing on attempt 2/2 transitions to dead_letter
            outcome = await fail_job(
                conn,
                org_id=org_id,
                job_id=job_id,
                worker_id=second_owner,
                lease_token=second_claim.lease_token,
                error_code="downstream_timeout",
            )
            assert outcome == "dead_letter"

            # Audited replay resets dead_letter -> queued and allows completion
            assert await replay_failed_job(conn, org_id=org_id, job_id=job_id) is True
            replayed_all = await claim_next_jobs(
                conn, worker_id="worker-c", batch_size=50, lease_seconds=30
            )
            replayed_claims = [j for j in replayed_all if j.org_id == org_id]
            assert len(replayed_claims) == 1
            done = await complete_job(
                conn,
                org_id=org_id,
                job_id=job_id,
                worker_id="worker-c",
                lease_token=replayed_claims[0].lease_token,
                result_url="/api/v1/exports/123",
            )
            assert done is True
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [])
        await close_loop_pools()
