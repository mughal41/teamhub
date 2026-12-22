"""Durable PostgreSQL job queue with transactional leases, jittered retries, and fencing."""

from __future__ import annotations

import json
import random
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from psycopg import AsyncConnection

from apps.platform.db import set_tenant_context


@dataclass(frozen=True, slots=True)
class ClaimedJob:
    job_id: uuid.UUID
    org_id: uuid.UUID
    job_type: str
    payload: dict[str, Any]
    attempt_count: int
    max_attempts: int
    lease_token: uuid.UUID
    lease_expires_at: datetime


async def enqueue_job(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    job_type: str,
    payload: dict[str, Any],
    requested_by_membership_id: uuid.UUID | None = None,
    max_attempts: int = 3,
    run_after: datetime | None = None,
) -> uuid.UUID:
    """Enqueue a durable tenant job and its minimal dispatch index entry in one transaction."""
    await set_tenant_context(conn, org_id=org_id)
    job_id = uuid.uuid4()
    now = datetime.now(UTC)
    scheduled_at = run_after or now

    await conn.execute(
        """
        INSERT INTO platform_job (
            id, org_id, job_type, status, payload, progress, result_url, error_code,
            attempt_count, max_attempts, lease_owner, lease_token, lease_expires_at,
            run_after, requested_by_membership_id, created_at, updated_at
        )
        VALUES (%s, %s, %s, 'queued', %s::jsonb, 0, '', '', 0, %s, '', NULL, NULL, %s, %s, %s, %s)
        """,
        (
            job_id,
            org_id,
            job_type,
            json.dumps(payload),
            max_attempts,
            scheduled_at,
            requested_by_membership_id,
            now,
            now,
        ),
    )
    await conn.execute(
        """
        INSERT INTO platform_job_dispatch (job_id, org_id, status, run_after, lease_expires_at)
        VALUES (%s, %s, 'queued', %s, NULL)
        """,
        (job_id, org_id, scheduled_at),
    )
    return job_id


async def claim_next_jobs(
    conn: AsyncConnection,
    *,
    worker_id: str,
    batch_size: int = 10,
    lease_seconds: int = 30,
) -> list[ClaimedJob]:
    """Claim bounded ready or expired-lease jobs using SKIP LOCKED and issue fencing tokens."""
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=lease_seconds)

    async with conn.transaction():
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT job_id, org_id
                FROM platform_job_dispatch
                WHERE (status = 'queued' AND run_after <= %s)
                   OR (status = 'running' AND lease_expires_at <= %s)
                ORDER BY run_after ASC
                LIMIT %s
                FOR UPDATE SKIP LOCKED
                """,
                (now, now, batch_size),
            )
            candidates = await cur.fetchall()

        if candidates:
            await conn.execute(
                """
                UPDATE platform_job_dispatch
                SET status = 'running', lease_expires_at = %s
                WHERE job_id = ANY(%s)
                """,
                (lease_until, [c[0] for c in candidates]),
            )

    claimed: list[ClaimedJob] = []
    for job_id, org_id in candidates:
        lease_token = uuid.uuid4()
        async with conn.transaction():
            await set_tenant_context(conn, org_id=org_id)
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    UPDATE platform_job
                    SET status = 'running',
                        attempt_count = attempt_count + 1,
                        lease_owner = %s,
                        lease_token = %s,
                        lease_expires_at = %s,
                        updated_at = %s
                    WHERE org_id = %s
                      AND id = %s
                      AND (
                          status = 'queued'
                          OR (status = 'running' AND lease_expires_at <= %s)
                      )
                    RETURNING job_type, payload, attempt_count, max_attempts
                    """,
                    (worker_id, lease_token, lease_until, now, org_id, job_id, now),
                )
                row = await cur.fetchone()
        if row is not None:
            claimed.append(
                ClaimedJob(
                    job_id=job_id,
                    org_id=org_id,
                    job_type=row[0],
                    payload=row[1] if isinstance(row[1], dict) else json.loads(row[1] or "{}"),
                    attempt_count=row[2],
                    max_attempts=row[3],
                    lease_token=lease_token,
                    lease_expires_at=lease_until,
                )
            )
    return claimed


async def renew_job_lease(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    lease_seconds: int = 30,
) -> bool:
    """Renew an active lease only if worker_id and lease_token still own the job."""
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=lease_seconds)
    async with conn.transaction():
        await set_tenant_context(conn, org_id=org_id)
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE platform_job
                SET lease_expires_at = %s, updated_at = %s
                WHERE org_id = %s
                  AND id = %s
                  AND status = 'running'
                  AND lease_owner = %s
                  AND lease_token = %s
                RETURNING id
                """,
                (lease_until, now, org_id, job_id, worker_id, lease_token),
            )
            row = await cur.fetchone()
        if row is None:
            return False
        await conn.execute(
            "UPDATE platform_job_dispatch SET lease_expires_at = %s WHERE job_id = %s",
            (lease_until, job_id),
        )
    return True


async def complete_job(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    result_url: str = "",
    progress: int = 100,
) -> bool:
    """Mark job succeeded only if the fencing token and owner still match."""
    now = datetime.now(UTC)
    async with conn.transaction():
        await set_tenant_context(conn, org_id=org_id)
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE platform_job
                SET status = 'succeeded',
                    progress = %s,
                    result_url = %s,
                    lease_token = NULL,
                    lease_expires_at = NULL,
                    updated_at = %s
                WHERE org_id = %s
                  AND id = %s
                  AND status = 'running'
                  AND lease_owner = %s
                  AND lease_token = %s
                RETURNING id
                """,
                (progress, result_url[:512], now, org_id, job_id, worker_id, lease_token),
            )
            row = await cur.fetchone()
        if row is None:
            return False
        await conn.execute(
            "UPDATE platform_job_dispatch SET status = 'done', lease_expires_at = NULL "
            "WHERE job_id = %s",
            (job_id,),
        )
    return True


async def fail_job(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    error_code: str,
    base_delay_seconds: float = 1.0,
) -> str | None:
    """Retry with bounded jitter or move to dead_letter when max_attempts is reached."""
    now = datetime.now(UTC)
    async with conn.transaction():
        await set_tenant_context(conn, org_id=org_id)
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT attempt_count, max_attempts
                FROM platform_job
                WHERE org_id = %s
                  AND id = %s
                  AND status = 'running'
                  AND lease_owner = %s
                  AND lease_token = %s
                FOR UPDATE
                """,
                (org_id, job_id, worker_id, lease_token),
            )
            row = await cur.fetchone()
        if row is None:
            return None

        attempt_count, max_attempts = row
        if attempt_count < max_attempts:
            backoff = min(60.0, base_delay_seconds * (2 ** max(0, attempt_count - 1)))
            jitter = random.uniform(0.0, min(1.0, base_delay_seconds))
            next_run = now + timedelta(seconds=backoff + jitter)
            await conn.execute(
                """
                UPDATE platform_job
                SET status = 'queued',
                    error_code = %s,
                    lease_owner = '',
                    lease_token = NULL,
                    lease_expires_at = NULL,
                    run_after = %s,
                    updated_at = %s
                WHERE org_id = %s AND id = %s
                """,
                (error_code[:64], next_run, now, org_id, job_id),
            )
            await conn.execute(
                """
                UPDATE platform_job_dispatch
                SET status = 'queued', run_after = %s, lease_expires_at = NULL
                WHERE job_id = %s
                """,
                (next_run, job_id),
            )
            return "requeued"

        await conn.execute(
            """
            UPDATE platform_job
            SET status = 'dead_letter',
                error_code = %s,
                lease_owner = '',
                lease_token = NULL,
                lease_expires_at = NULL,
                updated_at = %s
            WHERE org_id = %s AND id = %s
            """,
            (error_code[:64], now, org_id, job_id),
        )
        await conn.execute(
            "UPDATE platform_job_dispatch SET status = 'done', lease_expires_at = NULL "
            "WHERE job_id = %s",
            (job_id,),
        )
        return "dead_letter"


async def replay_failed_job(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    job_id: uuid.UUID,
) -> bool:
    """Re-queue a dead_letter or failed job for audited operator replay."""
    now = datetime.now(UTC)
    async with conn.transaction():
        await set_tenant_context(conn, org_id=org_id)
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE platform_job
                SET status = 'queued',
                    attempt_count = 0,
                    error_code = '',
                    run_after = %s,
                    updated_at = %s
                WHERE org_id = %s
                  AND id = %s
                  AND status IN ('failed', 'dead_letter')
                RETURNING id
                """,
                (now, now, org_id, job_id),
            )
            row = await cur.fetchone()
        if row is None:
            return False
        await conn.execute(
            """
            UPDATE platform_job_dispatch
            SET status = 'queued', run_after = %s, lease_expires_at = NULL
            WHERE job_id = %s
            """,
            (now, job_id),
        )
    return True
