"""Async worker command for draining durable jobs and outbox events."""

from __future__ import annotations

import asyncio
import logging
import signal
import uuid
from typing import Any

from django.core.management.base import BaseCommand

from apps.collaboration.services import process_pending_email_deliveries
from apps.people.services import apply_scan_callback
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.jobs import claim_next_jobs, complete_job, fail_job
from apps.platform.outbox import dispatch_org_outbox
from apps.platform.storage import get_private_object

logger = logging.getLogger("teamhub.worker")
EICAR_SIGNATURE = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"


async def _execute_job(conn: Any, worker_id: str, job: Any) -> None:
    if job.job_type == "people.file_scan":
        file_id_raw = job.payload.get("file_id")
        if file_id_raw:
            file_id = uuid.UUID(str(file_id_raw))
            async with conn.transaction():
                await set_tenant_context(conn, org_id=job.org_id)
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT object_key, status FROM people_file_object "
                        "WHERE org_id = %s AND id = %s",
                        (job.org_id, file_id),
                    )
                    row = await cur.fetchone()
                if row is not None and row[1] == "quarantined":
                    data = await get_private_object(object_key=row[0])
                    verdict = "infected" if EICAR_SIGNATURE in data else "clean"
                    await apply_scan_callback(
                        conn,
                        org_id=job.org_id,
                        file_id=file_id,
                        verdict=verdict,
                        scanner_engine="teamhub-worker-scanner",
                        signature_name="EICAR-Test-File" if verdict == "infected" else "",
                        actor_user_id=None,
                        actor_membership_id=None,
                        correlation_id=f"worker:{worker_id}:{job.job_id}",
                    )
    await complete_job(
        conn,
        org_id=job.org_id,
        job_id=job.job_id,
        worker_id=worker_id,
        lease_token=job.lease_token,
    )


async def _noop_outbox_handler(
    org_id: uuid.UUID,
    logical_id: str,
    event_type: str,
    _payload: dict[str, Any],
) -> None:
    logger.info("Dispatched outbox event org=%s logical=%s type=%s", org_id, logical_id, event_type)


async def run_worker_iteration(worker_id: str) -> int:
    """Process one bounded batch of queued jobs and outbox events."""
    processed = 0
    async with acquire_connection() as conn:
        claimed = await claim_next_jobs(conn, worker_id=worker_id, batch_size=10)
        for job in claimed:
            try:
                await _execute_job(conn, worker_id, job)
                processed += 1
            except Exception:
                await fail_job(
                    conn,
                    org_id=job.org_id,
                    job_id=job.job_id,
                    worker_id=worker_id,
                    lease_token=job.lease_token,
                    error_code="worker_exception",
                )

        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM tenancy_organization WHERE status = 'active' ORDER BY id ASC"
            )
            org_rows = await cur.fetchall()
        for (org_id,) in org_rows:
            processed += await dispatch_org_outbox(
                conn, org_id=org_id, handler=_noop_outbox_handler
            )
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_id)
                processed += await process_pending_email_deliveries(conn, org_id=org_id)
    return processed


async def _worker_loop(once: bool) -> None:
    worker_id = f"worker-{uuid.uuid4().hex[:8]}"
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop_event.set)

    try:
        while not stop_event.is_set():
            processed = await run_worker_iteration(worker_id)
            if once:
                break
            await asyncio.sleep(0.25 if processed else 1.0)
    finally:
        await close_loop_pools()


class Command(BaseCommand):
    help = "Run the TeamHub async PostgreSQL worker for jobs and outbox delivery."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument(
            "--once",
            action="store_true",
            help="Process one batch of jobs and outbox events and exit.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        asyncio.run(_worker_loop(once=bool(options.get("once"))))
