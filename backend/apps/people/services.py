"""Transactional services for TeamHub People, Documents, and Onboarding."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import time
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from django.conf import settings
from psycopg import AsyncConnection

from apps.platform.audit import record_audit_event
from apps.platform.cache import bump_auth_epoch, bump_hiring_epoch, bump_people_epoch
from apps.platform.idempotency import (
    complete_idempotency,
    compute_request_hash,
    reserve_idempotency,
)
from apps.platform.jobs import enqueue_job
from apps.platform.outbox import enqueue_outbox_event
from apps.platform.storage import (
    StorageError,
    copy_private_object,
    default_bucket_name,
    delete_private_object,
    get_private_object,
    put_private_object,
)
from apps.tenancy.policies import ActorContext, authorize_action

ALLOWED_UPLOAD_MIMES: frozenset[str] = frozenset(
    {
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
        "text/csv",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }
)
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
SENSITIVE_DRAFT_KEYS = frozenset({"bank_account_number", "ssn", "tax_pin", "raw_iban"})


class DomainError(Exception):
    """Structured domain error mapped to HTTP status codes in handlers."""

    def __init__(
        self,
        *,
        status: int,
        code: str,
        message: str,
        field_errors: dict[str, list[str]] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.field_errors = field_errors or {}


def _sanitize_filename(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", name.strip()).strip("._")
    return (cleaned or "upload.bin")[:120]


def _sanitize_draft_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Strip disallowed raw financial secret keys from persisted draft JSON."""
    cleaned: dict[str, Any] = {}
    for k, v in payload.items():
        if k in SENSITIVE_DRAFT_KEYS:
            continue
        if isinstance(v, dict):
            cleaned[k] = _sanitize_draft_payload(v)
        else:
            cleaned[k] = v
    return cleaned


def _document_visible_to_actor(
    *,
    actor: ActorContext,
    subject_membership_id: uuid.UUID | None,
    subject_teams: frozenset[uuid.UUID],
    visibility: str,
) -> bool:
    is_self = subject_membership_id is not None and subject_membership_id == actor.membership_id
    if is_self:
        return True
    has_hr = authorize_action(
        actor,
        "employees.sensitive.read",
        subject_membership_id=subject_membership_id,
        subject_team_ids=subject_teams,
    ) or authorize_action(actor, "employees.onboarding.manage")
    has_finance = authorize_action(actor, "compensation.payroll.manage")
    if visibility == "private":
        return has_hr
    if visibility == "hr":
        return has_hr
    if visibility == "finance":
        return has_finance or has_hr
    if visibility == "shared":
        return has_hr or has_finance
    return False


async def _load_employee_subject_scope(
    conn: AsyncConnection, *, org_id: uuid.UUID, employee_id: uuid.UUID
) -> tuple[uuid.UUID | None, frozenset[uuid.UUID], uuid.UUID] | None:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, membership_id, primary_team_id
            FROM people_employee
            WHERE org_id = %s AND id = %s
            """,
            (org_id, employee_id),
        )
        row = await cur.fetchone()
    if row is None:
        return None
    teams: set[uuid.UUID] = set()
    if row[2] is not None:
        teams.add(row[2])
    if row[1] is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT team_id FROM tenancy_team_assignment
                WHERE org_id = %s AND membership_id = %s
                  AND effective_from <= CURRENT_DATE
                  AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
                """,
                (org_id, row[1]),
            )
            for tr in await cur.fetchall():
                teams.add(tr[0])
    return row[1], frozenset(teams), row[0]


async def update_own_contact(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    expected_version: int,
    updates: dict[str, Any],
    correlation_id: str,
) -> dict[str, Any]:
    """Update only allowlisted self-service contact fields with If-Match optimistic concurrency."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT e.id, e.membership_id
            FROM people_employee e
            WHERE e.org_id = %s AND e.membership_id = %s
            FOR UPDATE
            """,
            (actor.org_id, actor.membership_id),
        )
        emp = await cur.fetchone()
    if emp is None:
        raise DomainError(status=404, code="not_found", message="Employee profile not found.")
    employee_id = emp[0]
    if not authorize_action(
        actor, "employees.profile.write", subject_membership_id=actor.membership_id
    ):
        raise DomainError(
            status=403, code="forbidden", message="Missing permission to update own profile."
        )

    await conn.execute(
        """
        INSERT INTO people_employee_contact (
            id, org_id, employee_id, personal_email, phone, alternate_phone,
            residential_address, city, country, emergency_contact_name,
            emergency_contact_phone, emergency_contact_relation,
            social_linkedin, social_x, gender, version, updated_at
        )
        VALUES (%s, %s, %s, '', '', '', '', '', '', '', '', '', '', '', '', 1, now())
        ON CONFLICT (org_id, employee_id) DO NOTHING
        """,
        (uuid.uuid4(), actor.org_id, employee_id),
    )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT version FROM people_employee_contact
            WHERE org_id = %s AND employee_id = %s
            FOR UPDATE
            """,
            (actor.org_id, employee_id),
        )
        crow = await cur.fetchone()
    assert crow is not None
    current_ver = int(crow[0])
    if current_ver != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Contact version conflict: expected {current_ver}, got {expected_version}.",
        )

    preferred_name = updates.pop("preferred_name", None)
    if preferred_name is not None:
        await conn.execute(
            """
            UPDATE people_employee
            SET preferred_name = %s, version = version + 1, updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (preferred_name, actor.org_id, employee_id),
        )

    allowed_contact_cols = {
        "personal_email",
        "phone",
        "alternate_phone",
        "residential_address",
        "city",
        "country",
        "emergency_contact_name",
        "emergency_contact_phone",
        "emergency_contact_relation",
        "social_linkedin",
        "social_x",
        "dob",
        "gender",
    }
    set_clauses: list[str] = ["version = version + 1", "updated_at = now()"]
    params: list[Any] = []
    changed_keys: list[str] = ["preferred_name"] if preferred_name is not None else []
    for key, value in updates.items():
        if key in allowed_contact_cols and value is not None:
            set_clauses.append(f"{key} = %s")
            params.append(value)
            changed_keys.append(key)

    params.extend([actor.org_id, employee_id])
    await conn.execute(
        f"UPDATE people_employee_contact SET {', '.join(set_clauses)} "
        "WHERE org_id = %s AND employee_id = %s",
        params,
    )
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.write",
        action="employee.contact_updated",
        resource_type="employee",
        resource_id=str(employee_id),
        correlation_id=correlation_id,
        safe_changes={"changed_fields": sorted(changed_keys)},
    )
    return {"employee_id": str(employee_id), "version": current_ver + 1, "updated": changed_keys}


async def create_employment_assignment(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    employee_id: uuid.UUID,
    employment_type: str,
    job_title: str,
    department_id: uuid.UUID | None,
    team_id: uuid.UUID | None,
    manager_membership_id: uuid.UUID | None,
    work_model: str | None,
    location: str | None,
    effective_from: date,
    effective_to: date | None,
    change_reason: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Record an effective-dated employment & reporting assignment change safely."""
    if not (
        authorize_action(actor, "employees.onboarding.manage")
        or actor.capabilities.get("employees.profile.write") == "org"
    ):
        raise DomainError(
            status=403,
            code="forbidden",
            message="Organization HR write capability is required for assignment changes.",
        )

    if effective_to is not None and effective_to < effective_from:
        raise DomainError(
            status=422,
            code="validation_error",
            message="effective_to cannot precede effective_from.",
            field_errors={"effective_to": ["Must be on or after effective_from."]},
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, membership_id, hire_date
            FROM people_employee
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, employee_id),
        )
        emp = await cur.fetchone()
    if emp is None:
        raise DomainError(status=404, code="not_found", message="Employee not found.")
    subject_membership_id: uuid.UUID | None = emp[1]

    if department_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM tenancy_department WHERE org_id = %s AND id = %s",
                (actor.org_id, department_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_department",
                    message="Department not found in organization.",
                )

    if team_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM tenancy_team WHERE org_id = %s AND id = %s",
                (actor.org_id, team_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_team",
                    message="Team not found in organization.",
                )

    if manager_membership_id is not None:
        if subject_membership_id is not None and manager_membership_id == subject_membership_id:
            raise DomainError(
                status=422,
                code="supervision_cycle",
                message="An employee cannot report to themselves.",
            )
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT status FROM tenancy_membership WHERE org_id = %s AND id = %s",
                (actor.org_id, manager_membership_id),
            )
            mrow = await cur.fetchone()
        if mrow is None or mrow[0] != "active":
            raise DomainError(
                status=422,
                code="invalid_manager",
                message="Manager membership must be active in this organization.",
            )

    # Close prior open interval strictly ending before effective_from; reject overlaps.
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, effective_from, effective_to
            FROM people_employment
            WHERE org_id = %s AND employee_id = %s
            ORDER BY effective_from DESC
            FOR UPDATE
            """,
            (actor.org_id, employee_id),
        )
        existing_rows = await cur.fetchall()

    for ex_id, ex_from, ex_to in existing_rows:
        if (
            ex_to is None
            and ex_from < effective_from
            and (effective_to is None or effective_to >= effective_from)
        ):
            # Cleanly close prior open-ended interval the day before the new assignment takes effect
            await conn.execute(
                """
                UPDATE people_employment
                SET effective_to = %s, updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (effective_from - timedelta(days=1), actor.org_id, ex_id),
            )
            continue

        ex_end = ex_to or date(9999, 12, 31)
        new_end = effective_to or date(9999, 12, 31)
        if ex_from <= new_end and effective_from <= ex_end:
            raise DomainError(
                status=409,
                code="assignment_date_overlap",
                message="Assignment effective dates overlap an existing employment interval.",
            )

    assign_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO people_employment (
            id, org_id, employee_id, employment_type, job_title,
            department_id, team_id, manager_membership_id,
            effective_from, effective_to, change_reason,
            created_by_membership_id, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now(), now())
        """,
        (
            assign_id,
            actor.org_id,
            employee_id,
            employment_type,
            job_title,
            department_id,
            team_id,
            manager_membership_id,
            effective_from,
            effective_to,
            change_reason,
            actor.membership_id,
        ),
    )

    today = datetime.now(UTC).date()
    is_currently_active = effective_from <= today and (
        effective_to is None or effective_to >= today
    )
    if is_currently_active:
        await conn.execute(
            """
            UPDATE people_employee
            SET
                employment_type = %s,
                job_title = %s,
                department_id = %s,
                primary_team_id = %s,
                work_model = COALESCE(%s, work_model),
                location = COALESCE(%s, location),
                version = version + 1,
                updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (
                employment_type,
                job_title,
                department_id,
                team_id,
                work_model,
                location,
                actor.org_id,
                employee_id,
            ),
        )
        if subject_membership_id is not None and team_id is not None:
            await conn.execute(
                """
                UPDATE tenancy_team_assignment
                SET effective_to = %s, is_primary = false, updated_at = now()
                WHERE org_id = %s
                  AND membership_id = %s
                  AND effective_to IS NULL
                  AND effective_from <= %s
                """,
                (
                    effective_from - timedelta(days=1),
                    actor.org_id,
                    subject_membership_id,
                    effective_from,
                ),
            )
            await conn.execute(
                """
                INSERT INTO tenancy_team_assignment (
                    id, org_id, membership_id, team_id, is_primary,
                    effective_from, effective_to, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, true, %s, %s, now(), now())
                """,
                (
                    uuid.uuid4(),
                    actor.org_id,
                    subject_membership_id,
                    team_id,
                    effective_from,
                    effective_to,
                ),
            )
        if subject_membership_id is not None and manager_membership_id is not None:
            await conn.execute(
                """
                UPDATE tenancy_supervision_assignment
                SET effective_to = %s, updated_at = now()
                WHERE org_id = %s
                  AND subordinate_membership_id = %s
                  AND effective_to IS NULL
                  AND effective_from <= %s
                """,
                (
                    effective_from - timedelta(days=1),
                    actor.org_id,
                    subject_membership_id,
                    effective_from,
                ),
            )
            try:
                await conn.execute(
                    """
                    INSERT INTO tenancy_supervision_assignment (
                        id, org_id, supervisor_membership_id, subordinate_membership_id,
                        effective_from, effective_to, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, now(), now())
                    """,
                    (
                        uuid.uuid4(),
                        actor.org_id,
                        manager_membership_id,
                        subject_membership_id,
                        effective_from,
                        effective_to,
                    ),
                )
            except Exception as exc:
                raise DomainError(
                    status=422,
                    code="supervision_cycle",
                    message="Reporting line assignment would create a supervision cycle.",
                ) from exc

    await bump_auth_epoch(conn, actor.org_id)
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.onboarding.manage",
        action="employee.assignment_changed",
        resource_type="employee",
        resource_id=str(employee_id),
        correlation_id=correlation_id,
        safe_changes={
            "assignment_id": str(assign_id),
            "effective_from": effective_from.isoformat(),
            "effective_to": effective_to.isoformat() if effective_to else None,
            "is_currently_active": is_currently_active,
        },
    )
    return {
        "assignment_id": str(assign_id),
        "employee_id": str(employee_id),
        "effective_from": effective_from.isoformat(),
        "effective_to": effective_to.isoformat() if effective_to else None,
        "applied_immediately": is_currently_active,
    }


async def record_policy_acknowledgment(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    target_employee_id: uuid.UUID | None,
    policy_code: str,
    policy_title: str,
    policy_version: str,
    ip_address: str,
    user_agent: str,
    correlation_id: str,
) -> dict[str, Any]:
    """Persist policy acknowledgment for self or HR-authorized employee and sync checklist."""
    if target_employee_id is None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM people_employee WHERE org_id = %s AND membership_id = %s",
                (actor.org_id, actor.membership_id),
            )
            row = await cur.fetchone()
        if row is None:
            raise DomainError(
                status=404, code="not_found", message="No linked employee record for actor."
            )
        employee_id = row[0]
        subj_membership_id = actor.membership_id
    else:
        scope = await _load_employee_subject_scope(
            conn, org_id=actor.org_id, employee_id=target_employee_id
        )
        if scope is None:
            raise DomainError(status=404, code="not_found", message="Employee not found.")
        subj_membership_id, _teams, employee_id = scope
        is_self = subj_membership_id == actor.membership_id
        if not (is_self or authorize_action(actor, "employees.onboarding.manage")):
            raise DomainError(
                status=403,
                code="forbidden",
                message="Not authorized to acknowledge policies for another employee.",
            )

    ack_id = uuid.uuid4()
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO people_policy_acknowledgment (
                id, org_id, employee_id, membership_id,
                policy_code, policy_title, policy_version,
                acknowledged_by_user_id, acknowledged_at, ip_address, user_agent, created_at
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, now(), %s, %s, now())
            ON CONFLICT (org_id, employee_id, policy_code, policy_version) DO NOTHING
            RETURNING id, acknowledged_at
            """,
            (
                ack_id,
                actor.org_id,
                employee_id,
                subj_membership_id or actor.membership_id,
                policy_code,
                policy_title,
                policy_version,
                user_id,
                ip_address[:64],
                user_agent[:255],
            ),
        )
        inserted = await cur.fetchone()
        if inserted is None:
            await cur.execute(
                """
                SELECT id, acknowledged_at
                FROM people_policy_acknowledgment
                WHERE org_id = %s AND employee_id = %s
                  AND policy_code = %s AND policy_version = %s
                """,
                (actor.org_id, employee_id, policy_code, policy_version),
            )
            existing = await cur.fetchone()
            assert existing is not None
            return {
                "acknowledgment_id": str(existing[0]),
                "employee_id": str(employee_id),
                "policy_code": policy_code,
                "policy_version": policy_version,
                "acknowledged_at": existing[1].isoformat(),
                "already_acknowledged": True,
            }

    await conn.execute(
        """
        UPDATE people_checklist_item
        SET status = 'completed', completed_by_membership_id = %s, updated_at = now()
        WHERE org_id = %s AND employee_id = %s
          AND item_key = %s AND status = 'pending'
        """,
        (actor.membership_id, actor.org_id, employee_id, f"policy:{policy_code}"),
    )
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.write",
        action="policy.acknowledged",
        resource_type="employee",
        resource_id=str(employee_id),
        correlation_id=correlation_id,
        safe_changes={"policy_code": policy_code, "policy_version": policy_version},
    )
    return {
        "acknowledgment_id": str(inserted[0]),
        "employee_id": str(employee_id),
        "policy_code": policy_code,
        "policy_version": policy_version,
        "acknowledged_at": inserted[1].isoformat(),
        "already_acknowledged": False,
    }


async def initiate_file_upload(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    target_employee_id: uuid.UUID | None,
    original_filename: str,
    content_type: str,
    size_bytes: int,
    title: str,
    category: str,
    tag: str,
    visibility: str,
    expires_on: date | None,
    internal_only: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Reserve quarantined FileObject + Document metadata after validating MIME and size."""
    norm_mime = content_type.split(";", 1)[0].strip().lower()
    if norm_mime not in ALLOWED_UPLOAD_MIMES:
        raise DomainError(
            status=422,
            code="unsupported_media_type",
            message=f"Content type '{norm_mime}' is not permitted.",
            field_errors={"content_type": ["Unsupported MIME type."]},
        )

    if target_employee_id is None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM people_employee WHERE org_id = %s AND membership_id = %s",
                (actor.org_id, actor.membership_id),
            )
            row = await cur.fetchone()
        if row is None:
            raise DomainError(
                status=404, code="not_found", message="Linked employee profile not found."
            )
        employee_id = row[0]
        is_self = True
    else:
        scope = await _load_employee_subject_scope(
            conn, org_id=actor.org_id, employee_id=target_employee_id
        )
        if scope is None:
            raise DomainError(status=404, code="not_found", message="Employee not found.")
        subj_mem, _teams, employee_id = scope
        is_self = subj_mem == actor.membership_id

    if not (is_self or authorize_action(actor, "employees.onboarding.manage")):
        raise DomainError(
            status=403, code="forbidden", message="Not authorized to upload files for this profile."
        )

    if internal_only and not authorize_action(actor, "employees.sensitive.read"):
        raise DomainError(
            status=403, code="forbidden", message="Only HR may upload internal-only documents."
        )

    file_id = uuid.uuid4()
    doc_id = uuid.uuid4()
    safe_name = _sanitize_filename(original_filename)
    object_key = f"quarantine/{actor.org_id}/{file_id}/{safe_name}"
    bucket = default_bucket_name()

    await conn.execute(
        """
        INSERT INTO people_file_object (
            id, org_id, owner_membership_id, employee_id, object_key, bucket,
            original_filename, content_type, size_bytes, sha256_hex, status,
            scanner_verdict, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, '', 'pending_upload', '', now(), now())
        """,
        (
            file_id,
            actor.org_id,
            actor.membership_id,
            employee_id,
            object_key,
            bucket,
            safe_name,
            norm_mime,
            size_bytes,
        ),
    )
    await conn.execute(
        """
        INSERT INTO people_document (
            id, org_id, employee_id, file_object_id, uploaded_by_membership_id,
            title, category, tag, visibility, status, expires_on, internal_only,
            version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending_scan', %s, %s, 1, now(), now())
        """,
        (
            doc_id,
            actor.org_id,
            employee_id,
            file_id,
            actor.membership_id,
            title,
            category,
            tag,
            visibility,
            expires_on,
            internal_only,
        ),
    )
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.write",
        action="document.upload_initiated",
        resource_type="document",
        resource_id=str(doc_id),
        correlation_id=correlation_id,
        safe_changes={"file_id": str(file_id), "category": category, "visibility": visibility},
    )
    return {
        "file_id": str(file_id),
        "document_id": str(doc_id),
        "status": "pending_upload",
        "upload_url": f"/api/v1/orgs/{actor.org_id}/files/uploads/{file_id}/content",
        "complete_url": f"/api/v1/orgs/{actor.org_id}/files/uploads/{file_id}/complete",
        "max_bytes": 26_214_400,
    }


async def store_quarantined_bytes(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    file_id: uuid.UUID,
    data: bytes,
    declared_content_type: str,
) -> dict[str, Any]:
    """Validate uploaded bytes and persist into quarantine prefix before scanning."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, owner_membership_id, object_key, content_type, size_bytes, status
            FROM people_file_object
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, file_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Upload reservation not found.")
    if row[1] != actor.membership_id and not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(status=404, code="not_found", message="Upload reservation not found.")
    if row[5] not in {"pending_upload", "quarantined"}:
        raise DomainError(
            status=409, code="invalid_upload_state", message="Upload can no longer accept bytes."
        )
    if len(data) != int(row[4]):
        raise DomainError(
            status=422,
            code="size_mismatch",
            message=f"Expected {row[4]} bytes, received {len(data)} bytes.",
        )

    norm_ct = declared_content_type.split(";", 1)[0].strip().lower()
    if norm_ct and norm_ct != "application/octet-stream" and norm_ct != row[3]:
        raise DomainError(
            status=422,
            code="mime_mismatch",
            message=f"Expected {row[3]}, got {norm_ct}.",
        )

    sha_hex = hashlib.sha256(data).hexdigest()
    await put_private_object(object_key=row[2], data=data, content_type=row[3])
    await conn.execute(
        """
        UPDATE people_file_object
        SET sha256_hex = %s, status = 'quarantined', uploaded_at = now(), updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (sha_hex, actor.org_id, file_id),
    )
    return {"file_id": str(file_id), "status": "quarantined", "sha256_hex": sha_hex}


async def complete_file_upload(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    file_id: uuid.UUID,
    sha256_hex: str | None,
    trigger_scan: bool,
    correlation_id: str,
) -> dict[str, Any]:
    """Finalize upload into quarantine and enqueue scanner verification job."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, owner_membership_id, status, sha256_hex
            FROM people_file_object
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, file_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="File object not found.")
    if row[1] != actor.membership_id and not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(status=404, code="not_found", message="File object not found.")
    if row[2] != "quarantined":
        raise DomainError(
            status=409,
            code="upload_bytes_missing",
            message="Upload bytes must be uploaded into quarantine before completion.",
        )
    if sha256_hex and row[3] and sha256_hex.lower() != row[3].lower():
        raise DomainError(
            status=422, code="checksum_mismatch", message="Uploaded file digest does not match."
        )

    job_id = None
    if trigger_scan:
        job_id = await enqueue_job(
            conn,
            org_id=actor.org_id,
            job_type="people.file_scan",
            payload={"file_id": str(file_id)},
            requested_by_membership_id=actor.membership_id,
        )
    await enqueue_outbox_event(
        conn,
        org_id=actor.org_id,
        logical_event_id=f"file-quarantined:{actor.org_id}:{file_id}",
        event_type="people.file.quarantined",
        payload={"file_id": str(file_id), "job_id": str(job_id) if job_id else None},
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.write",
        action="document.quarantined",
        resource_type="file_object",
        resource_id=str(file_id),
        correlation_id=correlation_id,
        safe_changes={"job_id": str(job_id) if job_id else None},
    )
    return {
        "file_id": str(file_id),
        "status": "quarantined",
        "scan_job_id": str(job_id) if job_id else None,
    }


async def apply_scan_callback(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    file_id: uuid.UUID,
    verdict: str,
    scanner_engine: str,
    signature_name: str,
    actor_user_id: uuid.UUID | None,
    actor_membership_id: uuid.UUID | None,
    correlation_id: str,
) -> dict[str, Any]:
    """Apply malware scan verdict: promote clean files to private prefix or purge infected files."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, object_key, content_type, status
            FROM people_file_object
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (org_id, file_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="File object not found.")
    if row[3] not in {"quarantined", "clean"}:
        raise DomainError(
            status=409, code="invalid_scan_state", message="File is not awaiting scan."
        )

    old_key = row[1]
    content_type = row[2]
    if verdict == "clean":
        new_key = (
            old_key.replace("quarantine/", "clean/", 1)
            if old_key.startswith("quarantine/")
            else old_key
        )
        if new_key != old_key:
            try:
                await copy_private_object(
                    source_key=old_key, dest_key=new_key, content_type=content_type
                )
            except StorageError as exc:
                raise DomainError(
                    status=409, code="storage_promote_failed", message=str(exc)
                ) from exc
        await conn.execute(
            """
            UPDATE people_file_object
            SET object_key = %s, status = 'clean', scanner_verdict = %s,
                scanned_at = now(), updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (new_key, f"{scanner_engine}:clean", org_id, file_id),
        )
        await conn.execute(
            """
            UPDATE people_document
            SET
                status = CASE
                    WHEN expires_on IS NOT NULL AND expires_on <= (CURRENT_DATE + 30)
                    THEN 'expiring_soon'
                    ELSE 'verified'
                END,
                version = version + 1,
                updated_at = now()
            WHERE org_id = %s AND file_object_id = %s AND deleted_at IS NULL
            """,
            (org_id, file_id),
        )
    else:
        await delete_private_object(object_key=old_key)
        await conn.execute(
            """
            UPDATE people_file_object
            SET status = 'infected', scanner_verdict = %s, scanned_at = now(), updated_at = now()
            WHERE org_id = %s AND id = %s
            """,
            (f"{scanner_engine}:{signature_name or 'infected'}", org_id, file_id),
        )
        await conn.execute(
            """
            UPDATE people_document
            SET status = 'quarantined', version = version + 1, updated_at = now()
            WHERE org_id = %s AND file_object_id = %s
            """,
            (org_id, file_id),
        )

    await bump_people_epoch(conn, org_id)
    await record_audit_event(
        conn,
        org_id=org_id,
        classification="security",
        actor_user_id=actor_user_id,
        actor_membership_id=actor_membership_id,
        effective_capability="employees.onboarding.manage",
        action=f"document.scan_{verdict}",
        resource_type="file_object",
        resource_id=str(file_id),
        correlation_id=correlation_id,
        safe_changes={"verdict": verdict, "scanner_engine": scanner_engine},
    )
    return {"file_id": str(file_id), "status": verdict}


def _sign_download_payload(payload_str: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        payload_str.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def create_signed_download_token(
    *,
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    membership_id: uuid.UUID,
    ttl_seconds: int = 60,
) -> tuple[str, int]:
    """Generate short-lived HMAC token bound to org, document, and actor membership."""
    capped_ttl = max(5, min(ttl_seconds, 300))
    exp = int(time.time()) + capped_ttl
    body = f"{org_id}:{document_id}:{membership_id}:{exp}"
    sig = _sign_download_payload(body)
    return f"{exp}.{sig}", exp


def verify_signed_download_token(
    token: str,
    *,
    org_id: uuid.UUID,
    document_id: uuid.UUID,
    membership_id: uuid.UUID,
) -> None:
    """Verify HMAC signature and expiry on short-lived document download tokens."""
    parts = token.split(".", 1)
    if len(parts) != 2 or not parts[0].isdigit():
        raise DomainError(
            status=403, code="invalid_download_token", message="Invalid download link."
        )
    exp = int(parts[0])
    expected_sig = _sign_download_payload(f"{org_id}:{document_id}:{membership_id}:{exp}")
    if not hmac.compare_digest(parts[1], expected_sig):
        raise DomainError(
            status=403, code="invalid_download_token", message="Invalid download link."
        )
    if int(time.time()) > exp:
        raise DomainError(
            status=403, code="download_token_expired", message="Download link expired."
        )


async def list_scoped_documents(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    employee_id: uuid.UUID | None = None,
) -> list[dict[str, Any]]:
    """List non-deleted documents visible to actor within tenant scope."""
    clauses = ["d.org_id = %s", "d.deleted_at IS NULL"]
    params: list[Any] = [actor.org_id]
    if employee_id is not None:
        clauses.append("d.employee_id = %s")
        params.append(employee_id)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                d.id, d.employee_id, e.membership_id, e.primary_team_id,
                d.title, d.category, d.tag, d.visibility, d.status,
                d.expires_on, d.internal_only, d.version, d.created_at,
                f.id, f.original_filename, f.content_type, f.size_bytes, f.status
            FROM people_document d
            JOIN people_file_object f ON f.org_id = d.org_id AND f.id = d.file_object_id
            LEFT JOIN people_employee e ON e.org_id = d.org_id AND e.id = d.employee_id
            WHERE {" AND ".join(clauses)}
            ORDER BY d.created_at DESC
            LIMIT 100
            """,
            params,
        )
        rows = await cur.fetchall()

    visible: list[dict[str, Any]] = []
    for r in rows:
        teams = frozenset([r[3]]) if r[3] else frozenset()
        if not _document_visible_to_actor(
            actor=actor,
            subject_membership_id=r[2],
            subject_teams=teams,
            visibility=r[7],
        ):
            continue
        is_self = r[2] == actor.membership_id
        if r[10] and is_self and not authorize_action(actor, "employees.sensitive.read"):
            continue
        visible.append(
            {
                "id": str(r[0]),
                "employee_id": str(r[1]) if r[1] else None,
                "title": r[4],
                "category": r[5],
                "tag": r[6],
                "visibility": r[7],
                "status": r[8],
                "expires_on": r[9].isoformat() if r[9] else None,
                "internal_only": bool(r[10]),
                "version": int(r[11]),
                "created_at": r[12].isoformat(),
                "file_id": str(r[13]),
                "original_filename": r[14],
                "content_type": r[15],
                "size_bytes": int(r[16]),
                "scan_status": r[17],
                "can_download": r[17] == "clean",
            }
        )
    return visible


async def issue_document_download(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    document_id: uuid.UUID,
    ttl_seconds: int,
    correlation_id: str,
) -> dict[str, Any]:
    """Authorize document download, verify clean scan state, and mint short-lived signed URL."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                d.id, d.employee_id, e.membership_id, e.primary_team_id,
                d.visibility, d.internal_only, d.deleted_at,
                f.id, f.status, f.original_filename, f.content_type
            FROM people_document d
            JOIN people_file_object f ON f.org_id = d.org_id AND f.id = d.file_object_id
            LEFT JOIN people_employee e ON e.org_id = d.org_id AND e.id = d.employee_id
            WHERE d.org_id = %s AND d.id = %s
            """,
            (actor.org_id, document_id),
        )
        row = await cur.fetchone()
    if row is None or row[6] is not None:
        raise DomainError(status=404, code="not_found", message="Document not found.")

    teams = frozenset([row[3]]) if row[3] else frozenset()
    if not _document_visible_to_actor(
        actor=actor, subject_membership_id=row[2], subject_teams=teams, visibility=row[4]
    ):
        raise DomainError(status=404, code="not_found", message="Document not found.")
    if (
        row[5]
        and row[2] == actor.membership_id
        and not authorize_action(actor, "employees.sensitive.read")
    ):
        raise DomainError(status=404, code="not_found", message="Document not found.")

    if row[8] != "clean":
        raise DomainError(
            status=409,
            code="document_quarantined",
            message=f"Document cannot be downloaded while file state is '{row[8]}'.",
        )

    token, exp = create_signed_download_token(
        org_id=actor.org_id,
        document_id=document_id,
        membership_id=actor.membership_id,
        ttl_seconds=ttl_seconds,
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.read",
        action="document.download_issued",
        resource_type="document",
        resource_id=str(document_id),
        correlation_id=correlation_id,
        safe_changes={"expires_epoch": exp},
    )
    return {
        "document_id": str(document_id),
        "download_url": (
            f"/api/v1/orgs/{actor.org_id}/documents/{document_id}/content?token={token}"
        ),
        "expires_at": datetime.fromtimestamp(exp, tz=UTC).isoformat(),
    }


async def read_authorized_document_bytes(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    document_id: uuid.UUID,
    token: str,
) -> tuple[bytes, str, str]:
    """Re-verify signed token, active permissions, and clean scan before returning bytes."""
    verify_signed_download_token(
        token, org_id=actor.org_id, document_id=document_id, membership_id=actor.membership_id
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                d.employee_id, e.membership_id, e.primary_team_id,
                d.visibility, d.internal_only, d.deleted_at,
                f.object_key, f.status, f.content_type, f.original_filename
            FROM people_document d
            JOIN people_file_object f ON f.org_id = d.org_id AND f.id = d.file_object_id
            LEFT JOIN people_employee e ON e.org_id = d.org_id AND e.id = d.employee_id
            WHERE d.org_id = %s AND d.id = %s
            """,
            (actor.org_id, document_id),
        )
        row = await cur.fetchone()
    if row is None or row[5] is not None:
        raise DomainError(status=404, code="not_found", message="Document not found.")

    teams = frozenset([row[2]]) if row[2] else frozenset()
    if not _document_visible_to_actor(
        actor=actor, subject_membership_id=row[1], subject_teams=teams, visibility=row[3]
    ):
        raise DomainError(status=403, code="forbidden", message="Document permission revoked.")
    if row[7] != "clean":
        raise DomainError(
            status=409, code="document_quarantined", message="File is no longer clean."
        )

    data = await get_private_object(object_key=row[6])
    return data, row[8], row[9]


async def delete_scoped_document(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    document_id: uuid.UUID,
    correlation_id: str,
) -> None:
    """Soft-delete document metadata, purge private file bytes, and emit audit."""
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                d.id, e.membership_id, e.primary_team_id,
                d.visibility, d.internal_only, d.deleted_at,
                f.id, f.object_key
            FROM people_document d
            JOIN people_file_object f ON f.org_id = d.org_id AND f.id = d.file_object_id
            LEFT JOIN people_employee e ON e.org_id = d.org_id AND e.id = d.employee_id
            WHERE d.org_id = %s AND d.id = %s
            FOR UPDATE OF d, f
            """,
            (actor.org_id, document_id),
        )
        row = await cur.fetchone()
    if row is None or row[5] is not None:
        raise DomainError(status=404, code="not_found", message="Document not found.")

    is_self = row[1] == actor.membership_id
    can_del = (
        (is_self and not row[4])
        or authorize_action(actor, "employees.onboarding.manage")
        or authorize_action(actor, "employees.sensitive.read")
    )
    if not can_del:
        raise DomainError(
            status=403, code="forbidden", message="Not authorized to delete this document."
        )

    await conn.execute(
        """
        UPDATE people_document
        SET deleted_at = now(), deleted_by_membership_id = %s,
            version = version + 1, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (actor.membership_id, actor.org_id, document_id),
    )
    await conn.execute(
        """
        UPDATE people_file_object
        SET status = 'deleted', updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (actor.org_id, row[6]),
    )
    await delete_private_object(object_key=row[7])
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.profile.write",
        action="document.deleted",
        resource_type="document",
        resource_id=str(document_id),
        correlation_id=correlation_id,
        safe_changes={"file_id": str(row[6])},
    )


async def seed_default_onboarding_template(
    conn: AsyncConnection, *, org_id: uuid.UUID
) -> uuid.UUID:
    """Ensure a default active onboarding template version exists for org_id."""
    tmpl_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO people_onboarding_template_version (
            id, org_id, name, version_number, status,
            required_documents, required_policies, default_fields, created_at
        )
        VALUES (
            %s, %s, 'Standard Onboarding', 1, 'active',
            %s::jsonb, %s::jsonb, %s::jsonb, now()
        )
        ON CONFLICT (org_id, name, version_number) DO NOTHING
        """,
        (
            tmpl_id,
            org_id,
            json.dumps(["Signed Employment Contract", "Work Eligibility Document"]),
            json.dumps(
                [
                    {
                        "code": "code_of_conduct",
                        "title": "Employee Code of Conduct",
                        "version": "1.0",
                    },
                    {
                        "code": "data_privacy",
                        "title": "Data Privacy & Confidentiality",
                        "version": "1.0",
                    },
                ]
            ),
            json.dumps({"work_model": "hybrid", "employment_type": "full_time"}),
        ),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id FROM people_onboarding_template_version
            WHERE org_id = %s AND name = 'Standard Onboarding' AND version_number = 1
            """,
            (org_id,),
        )
        row = await cur.fetchone()
    assert row is not None
    return row[0]


async def create_onboarding_draft(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    mode: str,
    template_version_id: uuid.UUID | None,
    current_step: int,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Create a validated, sanitized, versioned onboarding draft."""
    if not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing employees.onboarding.manage capability."
        )
    resolved_tmpl = template_version_id or await seed_default_onboarding_template(
        conn, org_id=actor.org_id
    )
    if template_version_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT 1 FROM people_onboarding_template_version WHERE org_id = %s AND id = %s",
                (actor.org_id, template_version_id),
            )
            if await cur.fetchone() is None:
                raise DomainError(
                    status=422,
                    code="invalid_template",
                    message="Onboarding template not found in organization.",
                )

    draft_id = uuid.uuid4()
    safe_payload = _sanitize_draft_payload(payload)
    await conn.execute(
        """
        INSERT INTO people_onboarding_draft (
            id, org_id, created_by_membership_id, template_version_id,
            mode, current_step, status, payload, version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, 'draft', %s::jsonb, 1, now(), now())
        """,
        (
            draft_id,
            actor.org_id,
            actor.membership_id,
            resolved_tmpl,
            mode,
            current_step,
            json.dumps(safe_payload),
        ),
    )
    return {
        "id": str(draft_id),
        "mode": mode,
        "template_version_id": str(resolved_tmpl),
        "current_step": current_step,
        "status": "draft",
        "payload": safe_payload,
        "version": 1,
    }


async def update_onboarding_draft(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    draft_id: uuid.UUID,
    expected_version: int,
    mode: str | None,
    current_step: int | None,
    status_val: str | None,
    payload: dict[str, Any] | None,
) -> dict[str, Any]:
    """Patch onboarding draft enforcing optimistic If-Match version."""
    if not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing employees.onboarding.manage capability."
        )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, mode, template_version_id, current_step, status, payload, version
            FROM people_onboarding_draft
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, draft_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Onboarding draft not found.")
    if row[4] == "submitted":
        raise DomainError(
            status=409, code="draft_already_submitted", message="Submitted draft is immutable."
        )
    if int(row[6]) != expected_version:
        raise DomainError(
            status=412,
            code="precondition_failed",
            message=f"Draft version conflict: expected {row[6]}, got {expected_version}.",
        )

    next_mode = mode or row[1]
    next_step = current_step if current_step is not None else int(row[3])
    next_status = status_val or row[4]
    existing_payload = row[5] if isinstance(row[5], dict) else json.loads(row[5] or "{}")
    next_payload = (
        _sanitize_draft_payload({**existing_payload, **payload})
        if payload is not None
        else existing_payload
    )

    await conn.execute(
        """
        UPDATE people_onboarding_draft
        SET mode = %s, current_step = %s, status = %s, payload = %s::jsonb,
            version = version + 1, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_mode, next_step, next_status, json.dumps(next_payload), actor.org_id, draft_id),
    )
    return {
        "id": str(draft_id),
        "mode": next_mode,
        "template_version_id": str(row[2]) if row[2] else None,
        "current_step": next_step,
        "status": next_status,
        "payload": next_payload,
        "version": int(row[6]) + 1,
    }


def _extract_employee_fields(
    payload: dict[str, Any], *, org_id: uuid.UUID
) -> tuple[dict[str, Any], dict[str, list[str]]]:
    errors: dict[str, list[str]] = {}
    full_name = str(payload.get("full_name") or "").strip()
    work_email = str(payload.get("work_email") or "").strip().lower()
    employee_number = str(payload.get("employee_number") or "").strip()
    job_title = str(payload.get("job_title") or "Team Member").strip()
    work_model = str(payload.get("work_model") or "hybrid").strip().lower()
    employment_type = str(payload.get("employment_type") or "full_time").strip().lower()
    location = str(payload.get("location") or "").strip()
    hire_raw = str(payload.get("hire_date") or "").strip()

    if not full_name:
        errors.setdefault("full_name", []).append("Full name is required.")
    if not work_email or "@" not in work_email or "." not in work_email.split("@", 1)[-1]:
        errors.setdefault("work_email", []).append("Valid work email is required.")
    if not employee_number:
        employee_number = f"EMP-{uuid.uuid4().hex[:6].upper()}"
    if work_model not in {"remote", "hybrid", "onsite"}:
        errors.setdefault("work_model", []).append("work_model must be remote, hybrid, or onsite.")
    if employment_type not in {"full_time", "part_time", "contract", "intern"}:
        errors.setdefault("employment_type", []).append("Invalid employment_type.")

    hire_date: date | None = None
    if not hire_raw:
        hire_date = datetime.now(UTC).date()
    else:
        try:
            hire_date = date.fromisoformat(hire_raw)
        except ValueError:
            errors.setdefault("hire_date", []).append("hire_date must be YYYY-MM-DD.")

    base_salary: Decimal | None = None
    if payload.get("base_salary_amount") not in (None, ""):
        try:
            base_salary = Decimal(str(payload["base_salary_amount"]))
            if base_salary < 0:
                errors.setdefault("base_salary_amount", []).append("Salary must be non-negative.")
        except InvalidOperation:
            errors.setdefault("base_salary_amount", []).append("Invalid decimal salary amount.")

    dept_id = None
    if payload.get("department_id"):
        try:
            dept_id = uuid.UUID(str(payload["department_id"]))
        except ValueError:
            errors.setdefault("department_id", []).append("Invalid department_id UUID.")

    team_id = None
    if payload.get("team_id"):
        try:
            team_id = uuid.UUID(str(payload["team_id"]))
        except ValueError:
            errors.setdefault("team_id", []).append("Invalid team_id UUID.")

    return (
        {
            "org_id": org_id,
            "employee_number": employee_number,
            "full_name": full_name,
            "preferred_name": str(payload.get("preferred_name") or "").strip(),
            "work_email": work_email,
            "job_title": job_title,
            "department_id": dept_id,
            "primary_team_id": team_id,
            "work_model": work_model,
            "employment_type": employment_type,
            "hire_date": hire_date,
            "location": location,
            "phone": str(payload.get("phone") or "").strip(),
            "personal_email": str(payload.get("personal_email") or "").strip().lower(),
            "payroll_currency": str(payload.get("payroll_currency") or "USD").strip()[:8],
            "base_salary_amount": base_salary,
        },
        errors,
    )


async def _create_employee_records(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    actor_membership_id: uuid.UUID,
    fields: dict[str, Any],
    template_version_id: uuid.UUID | None,
) -> uuid.UUID:
    """Insert employee, employment interval, contact, optional sensitive profile, and checklist."""
    emp_id = uuid.uuid4()
    await conn.execute(
        """
        INSERT INTO people_employee (
            id, org_id, membership_id, employee_number, full_name, preferred_name,
            work_email, job_title, department_id, primary_team_id,
            work_model, employment_type, status, hire_date, location,
            version, created_at, updated_at
        )
        VALUES (%s, %s, NULL, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', %s, %s, 1, now(), now())
        """,
        (
            emp_id,
            org_id,
            fields["employee_number"],
            fields["full_name"],
            fields["preferred_name"],
            fields["work_email"],
            fields["job_title"],
            fields["department_id"],
            fields["primary_team_id"],
            fields["work_model"],
            fields["employment_type"],
            fields["hire_date"],
            fields["location"],
        ),
    )
    await conn.execute(
        """
        INSERT INTO people_employment (
            id, org_id, employee_id, employment_type, job_title,
            department_id, team_id, effective_from, change_reason,
            created_by_membership_id, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'Initial onboarding', %s, now(), now())
        """,
        (
            uuid.uuid4(),
            org_id,
            emp_id,
            fields["employment_type"],
            fields["job_title"],
            fields["department_id"],
            fields["primary_team_id"],
            fields["hire_date"],
            actor_membership_id,
        ),
    )
    await conn.execute(
        """
        INSERT INTO people_employee_contact (
            id, org_id, employee_id, personal_email, phone, alternate_phone,
            residential_address, city, country, emergency_contact_name,
            emergency_contact_phone, emergency_contact_relation,
            social_linkedin, social_x, gender, version, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, '', '', '', '', '', '', '', '', '', '', 1, now())
        """,
        (uuid.uuid4(), org_id, emp_id, fields["personal_email"], fields["phone"]),
    )
    if fields["base_salary_amount"] is not None:
        await conn.execute(
            """
            INSERT INTO people_employee_sensitive_profile (
                id, org_id, employee_id, national_id_last4, tax_identifier_masked,
                bank_name, bank_account_last4, payroll_currency, base_salary_amount,
                pay_frequency, compliance_notes, version, updated_at
            )
            VALUES (%s, %s, %s, '', '', '', '', %s, %s, 'monthly', '', 1, now())
            """,
            (
                uuid.uuid4(),
                org_id,
                emp_id,
                fields["payroll_currency"],
                fields["base_salary_amount"],
            ),
        )
    if template_version_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT required_policies, required_documents
                FROM people_onboarding_template_version
                WHERE org_id = %s AND id = %s
                """,
                (org_id, template_version_id),
            )
            trow = await cur.fetchone()
        if trow is not None:
            pols = trow[0] if isinstance(trow[0], list) else json.loads(trow[0] or "[]")
            docs = trow[1] if isinstance(trow[1], list) else json.loads(trow[1] or "[]")
            for p in pols:
                code = str(p.get("code") or "policy")
                title = str(p.get("title") or code)
                await conn.execute(
                    """
                    INSERT INTO people_checklist_item (
                        id, org_id, employee_id, item_key, title, category,
                        status, waived_reason, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, 'policy', 'pending', '', now(), now())
                    ON CONFLICT (org_id, employee_id, item_key) DO NOTHING
                    """,
                    (uuid.uuid4(), org_id, emp_id, f"policy:{code}", title),
                )
            for idx, doc_title in enumerate(docs):
                await conn.execute(
                    """
                    INSERT INTO people_checklist_item (
                        id, org_id, employee_id, item_key, title, category,
                        status, waived_reason, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, 'document', 'pending', '', now(), now())
                    ON CONFLICT (org_id, employee_id, item_key) DO NOTHING
                    """,
                    (uuid.uuid4(), org_id, emp_id, f"doc:{idx}", str(doc_title)),
                )
    return emp_id


async def submit_onboarding_draft(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    draft_id: uuid.UUID,
    idempotency_key: str,
    send_invite: bool,
    correlation_id: str,
) -> tuple[int, dict[str, Any]]:
    """Convert an onboarding draft into an active employee transactionally with idempotency."""
    if not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing employees.onboarding.manage capability."
        )

    req_hash = compute_request_hash({"draft_id": str(draft_id), "send_invite": send_invite})
    idem = await reserve_idempotency(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        command_name="people.onboarding.submit",
        idempotency_key=idempotency_key,
        request_hash=req_hash,
    )
    if (
        idem.outcome == "replay"
        and idem.response_status is not None
        and idem.response_body is not None
    ):
        return idem.response_status, idem.response_body
    if idem.outcome == "mismatch":
        raise DomainError(
            status=409,
            code="idempotency_conflict",
            message="Idempotency-Key reused with different request parameters.",
        )
    if idem.outcome == "in_progress":
        raise DomainError(
            status=409,
            code="idempotency_in_progress",
            message="Submission is currently in progress.",
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, template_version_id, status, payload, submitted_employee_id
            FROM people_onboarding_draft
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, draft_id),
        )
        row = await cur.fetchone()
    if row is None:
        raise DomainError(status=404, code="not_found", message="Onboarding draft not found.")
    if row[2] == "submitted":
        raise DomainError(
            status=409, code="draft_already_submitted", message="Draft has already been submitted."
        )

    raw_payload = row[3] if isinstance(row[3], dict) else json.loads(row[3] or "{}")
    fields, errors = _extract_employee_fields(raw_payload, org_id=actor.org_id)
    if errors:
        raise DomainError(
            status=422,
            code="validation_error",
            message="Onboarding draft is missing required valid fields.",
            field_errors=errors,
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT 1 FROM people_employee
            WHERE org_id = %s
              AND (LOWER(work_email) = LOWER(%s) OR employee_number = %s)
            """,
            (actor.org_id, fields["work_email"], fields["employee_number"]),
        )
        if await cur.fetchone() is not None:
            raise DomainError(
                status=409,
                code="duplicate_employee",
                message="An employee with that work email or employee number already exists.",
            )

    emp_id = await _create_employee_records(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        fields=fields,
        template_version_id=row[1],
    )
    invite_id: uuid.UUID | None = None
    if send_invite:
        invite_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO tenancy_invite (
                id, org_id, email, invited_by_membership_id, status,
                expires_at, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, 'pending', now() + interval '7 days', now(), now())
            ON CONFLICT DO NOTHING
            """,
            (invite_id, actor.org_id, fields["work_email"], actor.membership_id),
        )

    await conn.execute(
        """
        UPDATE people_onboarding_draft
        SET status = 'submitted', submitted_employee_id = %s,
            version = version + 1, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (emp_id, actor.org_id, draft_id),
    )
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE hiring_application
            SET onboarded_employee_id = %s,
                version = version + 1,
                updated_at = now()
            WHERE org_id = %s AND onboarded_draft_id = %s
            RETURNING id
            """,
            (emp_id, actor.org_id, draft_id),
        )
        linked_app = await cur.fetchone()
    if linked_app is not None:
        await bump_hiring_epoch(conn, actor.org_id)
    await enqueue_outbox_event(
        conn,
        org_id=actor.org_id,
        logical_event_id=f"employee-onboarded:{actor.org_id}:{emp_id}",
        event_type="people.employee.onboarded",
        payload={"employee_id": str(emp_id), "draft_id": str(draft_id)},
    )
    await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.onboarding.manage",
        action="employee.onboarded",
        resource_type="employee",
        resource_id=str(emp_id),
        correlation_id=correlation_id,
        safe_changes={"draft_id": str(draft_id), "employee_number": fields["employee_number"]},
    )

    body = {
        "employee_id": str(emp_id),
        "draft_id": str(draft_id),
        "employee_number": fields["employee_number"],
        "work_email": fields["work_email"],
        "invite_id": str(invite_id) if invite_id else None,
        "status": "active",
    }
    assert idem.record_id is not None
    await complete_idempotency(
        conn, record_id=idem.record_id, response_status=201, response_body=body
    )
    return 201, body


def _validate_import_row_fields(
    *,
    raw: dict[str, Any],
    seen_emails: set[str],
    seen_numbers: set[str],
    existing_emails: set[str],
    existing_numbers: set[str],
    dept_map: dict[str, uuid.UUID],
    team_map: dict[str, uuid.UUID],
) -> tuple[dict[str, Any], list[dict[str, str]]]:
    diagnostics: list[dict[str, str]] = []
    text_fields = (
        "employee_number",
        "full_name",
        "work_email",
        "job_title",
        "department_name",
        "team_name",
        "location",
    )
    for field_name in text_fields:
        val = str(raw.get(field_name) or "")
        if val and val[0] in FORMULA_PREFIXES:
            diagnostics.append(
                {
                    "field": field_name,
                    "code": "formula_injection_blocked",
                    "message": f"Spreadsheet formula prefix blocked in {field_name}.",
                }
            )

    full_name = str(raw.get("full_name") or "").strip()
    work_email = str(raw.get("work_email") or "").strip().lower()
    emp_num = str(raw.get("employee_number") or "").strip()
    job_title = str(raw.get("job_title") or "Team Member").strip()
    dept_name = str(raw.get("department_name") or "").strip().lower()
    team_name = str(raw.get("team_name") or "").strip().lower()
    work_model = str(raw.get("work_model") or "onsite").strip().lower()
    emp_type = str(raw.get("employment_type") or "full_time").strip().lower()
    hire_raw = str(raw.get("hire_date") or "").strip()
    location = str(raw.get("location") or "").strip()

    if not full_name:
        diagnostics.append(
            {"field": "full_name", "code": "required", "message": "Full name is required."}
        )
    if not work_email or "@" not in work_email or "." not in work_email.split("@", 1)[-1]:
        diagnostics.append(
            {
                "field": "work_email",
                "code": "invalid_email",
                "message": "Valid work email required.",
            }
        )
    elif work_email in existing_emails:
        diagnostics.append(
            {
                "field": "work_email",
                "code": "already_exists",
                "message": "Work email already exists in organization.",
            }
        )
    elif work_email in seen_emails:
        diagnostics.append(
            {
                "field": "work_email",
                "code": "duplicate_in_batch",
                "message": "Duplicate work email in uploaded file.",
            }
        )
    else:
        seen_emails.add(work_email)

    if not emp_num:
        diagnostics.append(
            {
                "field": "employee_number",
                "code": "required",
                "message": "Employee number is required.",
            }
        )
    elif emp_num in existing_numbers:
        diagnostics.append(
            {
                "field": "employee_number",
                "code": "already_exists",
                "message": "Employee number already exists in organization.",
            }
        )
    elif emp_num in seen_numbers:
        diagnostics.append(
            {
                "field": "employee_number",
                "code": "duplicate_in_batch",
                "message": "Duplicate employee number in uploaded file.",
            }
        )
    else:
        seen_numbers.add(emp_num)

    if work_model not in {"remote", "hybrid", "onsite"}:
        diagnostics.append(
            {
                "field": "work_model",
                "code": "invalid_choice",
                "message": "Work model must be remote, hybrid, or onsite.",
            }
        )
    if emp_type not in {"full_time", "part_time", "contract", "intern"}:
        diagnostics.append(
            {
                "field": "employment_type",
                "code": "invalid_choice",
                "message": "Invalid employment type.",
            }
        )

    hire_iso = datetime.now(UTC).date().isoformat()
    if hire_raw:
        try:
            hire_iso = date.fromisoformat(hire_raw).isoformat()
        except ValueError:
            diagnostics.append(
                {
                    "field": "hire_date",
                    "code": "invalid_date",
                    "message": "hire_date must be YYYY-MM-DD.",
                }
            )

    dept_id = dept_map.get(dept_name) if dept_name else None
    if dept_name and dept_id is None:
        diagnostics.append(
            {
                "field": "department_name",
                "code": "unknown_department",
                "message": f"Department '{raw.get('department_name')}' does not exist.",
            }
        )

    team_id = team_map.get(team_name) if team_name else None
    if team_name and team_id is None:
        diagnostics.append(
            {
                "field": "team_name",
                "code": "unknown_team",
                "message": f"Team '{raw.get('team_name')}' does not exist.",
            }
        )

    normalized = {
        "employee_number": emp_num,
        "full_name": full_name,
        "preferred_name": "",
        "work_email": work_email,
        "job_title": job_title,
        "department_id": str(dept_id) if dept_id else None,
        "primary_team_id": str(team_id) if team_id else None,
        "work_model": work_model,
        "employment_type": emp_type,
        "hire_date": hire_iso,
        "location": location,
        "phone": "",
        "personal_email": "",
        "payroll_currency": "USD",
        "base_salary_amount": None,
    }
    return normalized, diagnostics


async def stage_import_batch(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    file_name: str,
    template_version_id: uuid.UUID | None,
    shared_config: dict[str, Any],
    rows: list[dict[str, Any]],
    correlation_id: str,
) -> dict[str, Any]:
    """Validate uploaded rows in dry-run preview mode and return per-row diagnostics."""
    if not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing employees.onboarding.manage capability."
        )

    resolved_tmpl = template_version_id or await seed_default_onboarding_template(
        conn, org_id=actor.org_id
    )
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT LOWER(work_email), employee_number FROM people_employee WHERE org_id = %s",
            (actor.org_id,),
        )
        emp_rows = await cur.fetchall()
        await cur.execute(
            "SELECT id, LOWER(name) FROM tenancy_department WHERE org_id = %s",
            (actor.org_id,),
        )
        dept_rows = await cur.fetchall()
        await cur.execute(
            "SELECT id, LOWER(name) FROM tenancy_team WHERE org_id = %s",
            (actor.org_id,),
        )
        team_rows = await cur.fetchall()

    existing_emails = {str(r[0]) for r in emp_rows}
    existing_numbers = {str(r[1]) for r in emp_rows}
    dept_map = {str(name): did for did, name in dept_rows}
    team_map = {str(name): tid for tid, name in team_rows}

    batch_id = uuid.uuid4()
    seen_emails: set[str] = set()
    seen_numbers: set[str] = set()
    valid_count = 0
    invalid_count = 0
    row_dtos: list[dict[str, Any]] = []

    await conn.execute(
        """
        INSERT INTO people_import_batch (
            id, org_id, created_by_membership_id, file_name, template_version_id,
            shared_config, status, total_rows, valid_rows, invalid_rows, committed_rows,
            version, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s::jsonb, 'previewed', %s, 0, 0, 0, 1, now(), now())
        """,
        (
            batch_id,
            actor.org_id,
            actor.membership_id,
            file_name[:200],
            resolved_tmpl,
            json.dumps(_sanitize_draft_payload(shared_config)),
            len(rows),
        ),
    )

    for idx, raw in enumerate(rows, start=1):
        row_key = str(raw.get("row_key") or f"row-{idx}")[:120]
        normalized, diagnostics = _validate_import_row_fields(
            raw=raw,
            seen_emails=seen_emails,
            seen_numbers=seen_numbers,
            existing_emails=existing_emails,
            existing_numbers=existing_numbers,
            dept_map=dept_map,
            team_map=team_map,
        )
        status = "valid" if not diagnostics else "invalid"
        if status == "valid":
            valid_count += 1
        else:
            invalid_count += 1

        row_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO people_import_row (
                id, org_id, batch_id, row_index, row_key,
                raw_payload, normalized_payload, status, diagnostics,
                error_message, updated_at
            )
            VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s::jsonb, '', now())
            """,
            (
                row_id,
                actor.org_id,
                batch_id,
                idx,
                row_key,
                json.dumps(raw),
                json.dumps(normalized),
                status,
                json.dumps(diagnostics),
            ),
        )
        row_dtos.append(
            {
                "row_index": idx,
                "row_key": row_key,
                "status": status,
                "diagnostics": diagnostics,
                "normalized": normalized,
                "created_employee_id": None,
            }
        )

    await conn.execute(
        """
        UPDATE people_import_batch
        SET valid_rows = %s, invalid_rows = %s, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (valid_count, invalid_count, actor.org_id, batch_id),
    )
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.onboarding.manage",
        action="import_batch.previewed",
        resource_type="import_batch",
        resource_id=str(batch_id),
        correlation_id=correlation_id,
        safe_changes={"total_rows": len(rows), "valid": valid_count, "invalid": invalid_count},
    )
    return {
        "batch_id": str(batch_id),
        "file_name": file_name,
        "status": "previewed",
        "total_rows": len(rows),
        "valid_rows": valid_count,
        "invalid_rows": invalid_count,
        "committed_rows": 0,
        "rows": row_dtos,
    }


async def commit_import_batch(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    user_id: uuid.UUID,
    batch_id: uuid.UUID,
    row_keys: list[str] | None,
    skip_invalid: bool,
    idempotency_key: str,
    correlation_id: str,
) -> tuple[int, dict[str, Any]]:
    """Commit staged valid rows idempotently per stable row_key with savepoint isolation."""
    if not authorize_action(actor, "employees.onboarding.manage"):
        raise DomainError(
            status=403, code="forbidden", message="Missing employees.onboarding.manage capability."
        )

    req_hash = compute_request_hash(
        {"batch_id": str(batch_id), "row_keys": row_keys, "skip_invalid": skip_invalid}
    )
    idem = await reserve_idempotency(
        conn,
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        command_name="people.import.commit",
        idempotency_key=idempotency_key,
        request_hash=req_hash,
    )
    if (
        idem.outcome == "replay"
        and idem.response_status is not None
        and idem.response_body is not None
    ):
        return idem.response_status, idem.response_body
    if idem.outcome == "mismatch":
        raise DomainError(
            status=409,
            code="idempotency_conflict",
            message="Idempotency-Key reused with different commit parameters.",
        )
    if idem.outcome == "in_progress":
        raise DomainError(
            status=409,
            code="idempotency_in_progress",
            message="Batch commit currently in progress.",
        )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT id, template_version_id, status
            FROM people_import_batch
            WHERE org_id = %s AND id = %s
            FOR UPDATE
            """,
            (actor.org_id, batch_id),
        )
        batch = await cur.fetchone()
    if batch is None:
        raise DomainError(status=404, code="not_found", message="Import batch not found.")

    async with conn.cursor() as cur:
        if row_keys is not None:
            await cur.execute(
                """
                SELECT id, row_index, row_key, normalized_payload, status, created_employee_id
                FROM people_import_row
                WHERE org_id = %s AND batch_id = %s AND row_key = ANY(%s)
                ORDER BY row_index ASC
                FOR UPDATE
                """,
                (actor.org_id, batch_id, row_keys),
            )
        else:
            await cur.execute(
                """
                SELECT id, row_index, row_key, normalized_payload, status, created_employee_id
                FROM people_import_row
                WHERE org_id = %s AND batch_id = %s
                ORDER BY row_index ASC
                FOR UPDATE
                """,
                (actor.org_id, batch_id),
            )
        batch_rows = await cur.fetchall()

    newly_committed = 0
    already_committed = 0
    failed_count = 0
    skipped_count = 0
    row_results: list[dict[str, Any]] = []

    for row_id, row_index, row_key, norm_raw, rstatus, existing_emp_id in batch_rows:
        if rstatus == "committed" and existing_emp_id is not None:
            already_committed += 1
            row_results.append(
                {
                    "row_index": row_index,
                    "row_key": row_key,
                    "status": "committed",
                    "created_employee_id": str(existing_emp_id),
                    "error": "",
                }
            )
            continue

        if rstatus == "invalid":
            if skip_invalid:
                skipped_count += 1
                row_results.append(
                    {
                        "row_index": row_index,
                        "row_key": row_key,
                        "status": "invalid",
                        "created_employee_id": None,
                        "error": "Skipped invalid row from preview diagnostics.",
                    }
                )
                continue
            raise DomainError(
                status=422,
                code="invalid_import_rows",
                message=f"Row '{row_key}' failed validation and skip_invalid=false.",
            )

        norm = norm_raw if isinstance(norm_raw, dict) else json.loads(norm_raw or "{}")
        fields, errors = _extract_employee_fields(norm, org_id=actor.org_id)
        if errors:
            failed_count += 1
            await conn.execute(
                """
                UPDATE people_import_row
                SET status = 'failed', error_message = %s, updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                ("Validation failed on commit.", actor.org_id, row_id),
            )
            row_results.append(
                {
                    "row_index": row_index,
                    "row_key": row_key,
                    "status": "failed",
                    "created_employee_id": None,
                    "error": "Validation failed on commit.",
                }
            )
            continue

        try:
            async with conn.transaction():
                emp_id = await _create_employee_records(
                    conn,
                    org_id=actor.org_id,
                    actor_membership_id=actor.membership_id,
                    fields=fields,
                    template_version_id=batch[1],
                )
            await conn.execute(
                """
                UPDATE people_import_row
                SET status = 'committed', created_employee_id = %s,
                    error_message = '', updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (emp_id, actor.org_id, row_id),
            )
            newly_committed += 1
            row_results.append(
                {
                    "row_index": row_index,
                    "row_key": row_key,
                    "status": "committed",
                    "created_employee_id": str(emp_id),
                    "error": "",
                }
            )
        except Exception as exc:
            failed_count += 1
            msg = "Duplicate email or employee number conflict."
            if "foreign key" in str(exc).lower():
                msg = "Invalid department or team reference."
            await conn.execute(
                """
                UPDATE people_import_row
                SET status = 'failed', error_message = %s, updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (msg, actor.org_id, row_id),
            )
            row_results.append(
                {
                    "row_index": row_index,
                    "row_key": row_key,
                    "status": "failed",
                    "created_employee_id": None,
                    "error": msg,
                }
            )

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                COUNT(*) FILTER (WHERE status = 'committed'),
                COUNT(*) FILTER (WHERE status IN ('failed', 'invalid'))
            FROM people_import_row
            WHERE org_id = %s AND batch_id = %s
            """,
            (actor.org_id, batch_id),
        )
        counts = await cur.fetchone()
    total_committed = int(counts[0]) if counts else 0
    total_issues = int(counts[1]) if counts else 0
    next_status = "completed" if total_issues == 0 else "partial_failure"

    await conn.execute(
        """
        UPDATE people_import_batch
        SET status = %s, committed_rows = %s, version = version + 1, updated_at = now()
        WHERE org_id = %s AND id = %s
        """,
        (next_status, total_committed, actor.org_id, batch_id),
    )
    if newly_committed > 0:
        await bump_people_epoch(conn, actor.org_id)
    await record_audit_event(
        conn,
        org_id=actor.org_id,
        classification="hr",
        actor_user_id=user_id,
        actor_membership_id=actor.membership_id,
        effective_capability="employees.onboarding.manage",
        action="import_batch.committed",
        resource_type="import_batch",
        resource_id=str(batch_id),
        correlation_id=correlation_id,
        safe_changes={
            "newly_committed": newly_committed,
            "already_committed": already_committed,
            "failed": failed_count,
            "skipped_invalid": skipped_count,
        },
    )

    body = {
        "batch_id": str(batch_id),
        "status": next_status,
        "newly_committed": newly_committed,
        "already_committed": already_committed,
        "failed": failed_count,
        "skipped_invalid": skipped_count,
        "total_committed": total_committed,
        "rows": row_results,
    }
    assert idem.record_id is not None
    await complete_idempotency(
        conn, record_id=idem.record_id, response_status=200, response_body=body
    )
    return 200, body
