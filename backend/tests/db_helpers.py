"""Shared test helpers for cleaning up synthetic tenant test fixtures."""

from __future__ import annotations

import uuid

import httpx
from psycopg import AsyncConnection

from apps.platform.db import set_tenant_context


async def obtain_csrf_header(client: httpx.AsyncClient) -> dict[str, str]:
    """Fetch same-origin CSRF token and return header dict for unsafe requests."""
    resp = await client.get("/api/v1/auth/csrf")
    assert resp.status_code == 200
    token = resp.json()["csrf_token"]
    return {"X-CSRFToken": token}


async def cleanup_test_tenants(
    conn: AsyncConnection,
    org_ids: list[uuid.UUID],
    user_ids: list[uuid.UUID],
) -> None:
    """Remove synthetic test organizations and users in FK-safe, RLS-compliant order."""
    async with conn.transaction():
        if org_ids:
            await conn.execute(
                "SET CONSTRAINTS tenancy_membership_last_admin_trg, "
                "tenancy_org_cfg_immutable_delete_trg, "
                "platform_audit_immutable_delete_trg DEFERRED"
            )
            for oid in org_ids:
                await set_tenant_context(conn, org_id=oid)
                await conn.execute("DELETE FROM platform_tenant_epoch WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM platform_audit_event WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM platform_idempotency_record WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM platform_outbox_event WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM platform_job WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM platform_job_dispatch WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_delivery_attempt WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_notification WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM collab_notification_preference WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM collab_inbox_message WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_inbox_recipient WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_inbox_thread WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_event_participant WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_calendar_event WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM collab_task WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM reviews_answer WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM reviews_record WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM reviews_assignment WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM reviews_cycle WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM hiring_interview_participant WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM hiring_interview WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM hiring_stage_event WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM hiring_application WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM hiring_candidate WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM hiring_job_opening WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_leave_ledger_entry WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_leave_request WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM time_leave_policy_version WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM time_attendance_correction WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM time_punch_event WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_attendance_day WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_holiday_calendar WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_shift_assignment WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM time_shift_version WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_import_row WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_import_batch WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_checklist_item WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_onboarding_draft WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM people_onboarding_template_version WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM people_document WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_file_object WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM people_policy_acknowledgment WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM people_employee_sensitive_profile WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM people_employee_contact WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_employment WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM people_employee WHERE org_id = %s", (oid,))
                await conn.execute(
                    "DELETE FROM tenancy_org_config_revision WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_capability_grant WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_role_grant WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_role_version WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_role_template WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_supervision_assignment WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute(
                    "DELETE FROM tenancy_team_assignment WHERE org_id = %s",
                    (oid,),
                )
                await conn.execute("DELETE FROM tenancy_team WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM tenancy_department WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM tenancy_invite WHERE org_id = %s", (oid,))
                await conn.execute("DELETE FROM tenancy_membership WHERE org_id = %s", (oid,))
            await conn.execute("DELETE FROM tenancy_organization WHERE id = ANY(%s)", (org_ids,))
        if user_ids:
            await conn.execute("DELETE FROM identity_token WHERE user_id = ANY(%s)", (user_ids,))
            await conn.execute("DELETE FROM identity_session WHERE user_id = ANY(%s)", (user_ids,))
            await conn.execute("DELETE FROM identity_user WHERE id = ANY(%s)", (user_ids,))
