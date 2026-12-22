"""DB-backed integration tests for outbox dispatch and logical-event replay deduplication."""

from __future__ import annotations

import uuid
from typing import Any

import pytest

from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from apps.platform.outbox import dispatch_org_outbox, enqueue_outbox_event
from tests.db_helpers import cleanup_test_tenants


@pytest.mark.asyncio
async def test_outbox_replay_deduplicates_logical_event_and_worker_crash() -> None:
    """Verify ON CONFLICT logical_event_id dedup and safe replay after mid-batch crash."""
    org_id = uuid.uuid4()
    delivered: list[tuple[str, str]] = []
    seen_logical_ids: set[str] = set()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'Outbox Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"obx-{org_id.hex[:6]}"),
                )
                first_id = await enqueue_outbox_event(
                    conn,
                    org_id=org_id,
                    logical_event_id="invite:ev-1",
                    event_type="identity.invite.sent",
                    payload={"invite_id": "inv-1"},
                )
                dup_id = await enqueue_outbox_event(
                    conn,
                    org_id=org_id,
                    logical_event_id="invite:ev-1",
                    event_type="identity.invite.sent",
                    payload={"invite_id": "inv-1"},
                )
                assert first_id is not None
                assert dup_id is None

            # Simulate transient failure inside handler before commit -> tx rolls back cleanly
            async def flaky_handler(
                _org: uuid.UUID,
                logical_id: str,
                event_type: str,
                _payload: dict[str, Any],
            ) -> None:
                if logical_id not in seen_logical_ids:
                    seen_logical_ids.add(logical_id)
                raise RuntimeError("simulated_crash_before_commit")

            with pytest.raises(RuntimeError, match="simulated_crash_before_commit"):
                await dispatch_org_outbox(conn, org_id=org_id, handler=flaky_handler)

            # Event must still be pending in outbox so replay succeeds cleanly
            async def idempotent_adapter(
                _org: uuid.UUID,
                logical_id: str,
                event_type: str,
                _payload: dict[str, Any],
            ) -> None:
                if (logical_id, event_type) not in delivered:
                    delivered.append((logical_id, event_type))

            count_1 = await dispatch_org_outbox(conn, org_id=org_id, handler=idempotent_adapter)
            count_2 = await dispatch_org_outbox(conn, org_id=org_id, handler=idempotent_adapter)
            assert count_1 == 1
            assert count_2 == 0
            assert delivered == [("invite:ev-1", "identity.invite.sent")]

            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_id)
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT status, attempt_count FROM platform_outbox_event "
                        "WHERE org_id = %s AND logical_event_id = 'invite:ev-1'",
                        (org_id,),
                    )
                    row = await cur.fetchone()
                assert row == ("dispatched", 1)
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_id], [])
        await close_loop_pools()
