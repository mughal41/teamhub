"""Scoped directory queries, shared counts, and role-safe field projections."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from psycopg import AsyncConnection

from apps.platform.cache import build_cache_key, get_tenant_epochs, scoped_read_cache
from apps.tenancy.policies import SCOPE_RANK, ActorContext, authorize_action


def _encode_cursor(hire_date: date, emp_id: uuid.UUID) -> str:
    return f"{hire_date.isoformat()}|{emp_id}"


def _decode_cursor(cursor: str | None) -> tuple[date, uuid.UUID] | None:
    if not cursor:
        return None
    parts = cursor.split("|", 1)
    if len(parts) != 2:
        return None
    try:
        return date.fromisoformat(parts[0]), uuid.UUID(parts[1])
    except ValueError:
        return None


def _build_scope_where(
    actor: ActorContext,
    *,
    alias: str = "e",
    capability: str = "employees.directory.read",
) -> tuple[str, list[Any]]:
    """Build SQL WHERE fragment matching ActorContext scope on people_employee rows."""
    scope = actor.capabilities.get(capability, "none")
    rank = SCOPE_RANK.get(scope, 0)
    if rank == 0:
        return "FALSE", []
    if scope == "org":
        return "TRUE", []
    if scope == "self":
        return f"{alias}.membership_id = %s", [actor.membership_id]
    if scope == "assigned_juniors":
        allowed = list(actor.junior_membership_ids | {actor.membership_id})
        return f"{alias}.membership_id = ANY(%s)", [allowed]
    if scope == "team":
        team_list = list(actor.team_ids)
        if not team_list:
            return f"{alias}.membership_id = %s", [actor.membership_id]
        clause = (
            f"({alias}.membership_id = %s "
            f"OR {alias}.primary_team_id = ANY(%s) "
            f"OR EXISTS ("
            f"SELECT 1 FROM tenancy_team_assignment ta "
            f"WHERE ta.org_id = {alias}.org_id "
            f"AND ta.membership_id = {alias}.membership_id "
            f"AND ta.team_id = ANY(%s) "
            f"AND ta.effective_from <= CURRENT_DATE "
            f"AND (ta.effective_to IS NULL OR ta.effective_to >= CURRENT_DATE)"
            f"))"
        )
        return clause, [actor.membership_id, team_list, team_list]
    return "FALSE", []


def _format_decimal(val: Decimal | None) -> str | None:
    if val is None:
        return None
    return format(val.quantize(Decimal("0.01")), "f")


async def list_scoped_directory(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    search: str = "",
    status_filter: str | None = None,
    department_id: uuid.UUID | None = None,
    team_id: uuid.UUID | None = None,
    work_model: str | None = None,
    limit: int = 25,
    cursor: str | None = None,
) -> dict[str, Any]:
    """Return scoped directory rows, counts from the same predicate, and next cursor."""
    auth_epoch, people_epoch = await get_tenant_epochs(conn, actor.org_id)
    cache_params = {
        "search": search.strip().lower(),
        "status": status_filter or "",
        "department_id": str(department_id) if department_id else "",
        "team_id": str(team_id) if team_id else "",
        "work_model": work_model or "",
        "limit": limit,
        "cursor": cursor or "",
    }
    cache_key = build_cache_key(
        namespace="people.directory",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_epoch,
        people_epoch=people_epoch,
        params=cache_params,
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    scope_sql, scope_params = _build_scope_where(actor, alias="e")
    clauses: list[str] = ["e.org_id = %s", scope_sql]
    params: list[Any] = [actor.org_id, *scope_params]

    clean_search = search.strip()
    if clean_search:
        like_term = f"%{clean_search}%"
        clauses.append(
            "(e.full_name ILIKE %s OR e.preferred_name ILIKE %s "
            "OR e.work_email ILIKE %s OR e.employee_number ILIKE %s OR e.job_title ILIKE %s)"
        )
        params.extend([like_term, like_term, like_term, like_term, like_term])

    if status_filter:
        clauses.append("e.status = %s")
        params.append(status_filter)
    if department_id is not None:
        clauses.append("e.department_id = %s")
        params.append(department_id)
    if team_id is not None:
        clauses.append(
            "(e.primary_team_id = %s OR EXISTS ("
            "SELECT 1 FROM tenancy_team_assignment tqf "
            "WHERE tqf.org_id = e.org_id AND tqf.membership_id = e.membership_id "
            "AND tqf.team_id = %s AND tqf.effective_from <= CURRENT_DATE "
            "AND (tqf.effective_to IS NULL OR tqf.effective_to >= CURRENT_DATE)"
            "))"
        )
        params.extend([team_id, team_id])
    if work_model:
        clauses.append("e.work_model = %s")
        params.append(work_model)

    where_sql = " AND ".join(clauses)

    # Counts use the exact same scoped predicate (and never leak excluded records).
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT e.status, COUNT(*)
            FROM people_employee e
            WHERE {where_sql}
            GROUP BY e.status
            """,
            params,
        )
        status_rows = await cur.fetchall()

        await cur.execute(
            f"""
            SELECT COALESCE(d.name, 'Unassigned'), e.department_id, COUNT(*)
            FROM people_employee e
            LEFT JOIN tenancy_department d
              ON d.org_id = e.org_id AND d.id = e.department_id
            WHERE {where_sql}
            GROUP BY d.name, e.department_id
            ORDER BY COUNT(*) DESC, COALESCE(d.name, 'Unassigned') ASC
            """,
            params,
        )
        dept_rows = await cur.fetchall()

        await cur.execute(
            f"""
            SELECT e.work_model, COUNT(*)
            FROM people_employee e
            WHERE {where_sql}
            GROUP BY e.work_model
            """,
            params,
        )
        model_rows = await cur.fetchall()

    by_status = {str(s): int(c) for s, c in status_rows}
    total = sum(by_status.values())
    by_department = [
        {
            "department_id": str(did) if did else None,
            "department_name": str(dname),
            "count": int(cnt),
        }
        for dname, did, cnt in dept_rows
    ]
    by_work_model = {str(wm): int(c) for wm, c in model_rows}

    # Cursor pagination ordered deterministically by (hire_date DESC, id DESC)
    page_clauses = list(clauses)
    page_params = list(params)
    decoded = _decode_cursor(cursor)
    if decoded is not None:
        c_date, c_id = decoded
        page_clauses.append("(e.hire_date, e.id) < (%s, %s)")
        page_params.extend([c_date, c_id])

    page_where = " AND ".join(page_clauses)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            SELECT
                e.id,
                e.employee_number,
                e.full_name,
                e.preferred_name,
                e.work_email,
                e.job_title,
                e.department_id,
                COALESCE(d.name, ''),
                e.primary_team_id,
                COALESCE(t.name, ''),
                e.work_model,
                e.employment_type,
                e.status,
                e.hire_date,
                e.location,
                e.membership_id,
                e.version
            FROM people_employee e
            LEFT JOIN tenancy_department d
              ON d.org_id = e.org_id AND d.id = e.department_id
            LEFT JOIN tenancy_team t
              ON t.org_id = e.org_id AND t.id = e.primary_team_id
            WHERE {page_where}
            ORDER BY e.hire_date DESC, e.id DESC
            LIMIT %s
            """,
            [*page_params, limit + 1],
        )
        rows = await cur.fetchall()

    has_more = len(rows) > limit
    page_rows = rows[:limit]
    next_cursor = (
        _encode_cursor(page_rows[-1][13], page_rows[-1][0]) if has_more and page_rows else None
    )

    items = [
        {
            "id": str(r[0]),
            "employee_number": r[1],
            "full_name": r[2],
            "preferred_name": r[3],
            "work_email": r[4],
            "job_title": r[5],
            "department_id": str(r[6]) if r[6] else None,
            "department_name": r[7],
            "primary_team_id": str(r[8]) if r[8] else None,
            "primary_team_name": r[9],
            "work_model": r[10],
            "employment_type": r[11],
            "status": r[12],
            "hire_date": r[13].isoformat(),
            "location": r[14],
            "is_self": r[15] == actor.membership_id if r[15] else False,
            "version": int(r[16]),
        }
        for r in page_rows
    ]

    result = {
        "items": items,
        "next_cursor": next_cursor,
        "counts": {
            "total": total,
            "by_status": by_status,
            "by_department": by_department,
            "by_work_model": by_work_model,
        },
        "cache_epoch": {"auth": auth_epoch, "people": people_epoch},
    }
    scoped_read_cache.set(cache_key, result)
    return result


async def get_scoped_employee_detail(
    conn: AsyncConnection,
    *,
    actor: ActorContext,
    employee_id: uuid.UUID,
) -> dict[str, Any] | None:
    """Return role-projected employee detail if actor is authorized, else None (404)."""
    auth_epoch, people_epoch = await get_tenant_epochs(conn, actor.org_id)
    cache_key = build_cache_key(
        namespace="people.detail",
        org_id=actor.org_id,
        actor_membership_id=actor.membership_id,
        auth_epoch=auth_epoch,
        people_epoch=people_epoch,
        params={"employee_id": str(employee_id)},
    )
    cached = scoped_read_cache.get(cache_key)
    if cached is not None:
        return cached

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                e.id,
                e.membership_id,
                e.employee_number,
                e.full_name,
                e.preferred_name,
                e.work_email,
                e.job_title,
                e.department_id,
                COALESCE(d.name, ''),
                e.primary_team_id,
                COALESCE(t.name, ''),
                e.work_model,
                e.employment_type,
                e.status,
                e.hire_date,
                e.termination_date,
                e.location,
                e.avatar_file_id,
                e.version,
                e.updated_at
            FROM people_employee e
            LEFT JOIN tenancy_department d
              ON d.org_id = e.org_id AND d.id = e.department_id
            LEFT JOIN tenancy_team t
              ON t.org_id = e.org_id AND t.id = e.primary_team_id
            WHERE e.org_id = %s AND e.id = %s
            """,
            (actor.org_id, employee_id),
        )
        emp = await cur.fetchone()
    if emp is None:
        return None

    subject_membership_id: uuid.UUID | None = emp[1]
    subject_teams: set[uuid.UUID] = set()
    if emp[9] is not None:
        subject_teams.add(emp[9])
    if subject_membership_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT team_id
                FROM tenancy_team_assignment
                WHERE org_id = %s
                  AND membership_id = %s
                  AND effective_from <= CURRENT_DATE
                  AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
                """,
                (actor.org_id, subject_membership_id),
            )
            for row in await cur.fetchall():
                subject_teams.add(row[0])

    is_self = subject_membership_id is not None and subject_membership_id == actor.membership_id
    team_fset = frozenset(subject_teams)

    can_read_profile = (
        is_self and actor.capabilities.get("employees.profile.read", "none") != "none"
    ) or authorize_action(
        actor,
        "employees.profile.read",
        subject_membership_id=subject_membership_id,
        subject_team_ids=team_fset,
    )
    can_read_directory = authorize_action(
        actor,
        "employees.directory.read",
        subject_membership_id=subject_membership_id,
        subject_team_ids=team_fset,
    )
    can_read_sensitive = authorize_action(
        actor,
        "employees.sensitive.read",
        subject_membership_id=subject_membership_id,
        subject_team_ids=team_fset,
    )
    can_read_payroll = authorize_action(
        actor,
        "compensation.payroll.manage",
        subject_membership_id=subject_membership_id,
        subject_team_ids=team_fset,
    )
    can_read_admin = authorize_action(
        actor,
        "admin.roles.manage",
        subject_membership_id=subject_membership_id,
        subject_team_ids=team_fset,
    )

    if not (
        can_read_profile
        or can_read_directory
        or can_read_sensitive
        or can_read_payroll
        or can_read_admin
    ):
        return None

    show_contact = bool(is_self or can_read_sensitive)
    show_hr_compliance = bool(
        is_self or can_read_sensitive or authorize_action(actor, "employees.onboarding.manage")
    )
    show_payroll_identity = bool(can_read_payroll)
    show_admin_identity = bool(is_self or can_read_admin)
    show_assignments = bool(is_self or can_read_profile or can_read_sensitive or can_read_admin)

    contact_payload: dict[str, Any] | None = None
    if show_contact:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT
                    personal_email, phone, alternate_phone, residential_address,
                    city, country, emergency_contact_name, emergency_contact_phone,
                    emergency_contact_relation, social_linkedin, social_x, dob, gender, version
                FROM people_employee_contact
                WHERE org_id = %s AND employee_id = %s
                """,
                (actor.org_id, employee_id),
            )
            crow = await cur.fetchone()
        contact_payload = (
            {
                "personal_email": crow[0],
                "phone": crow[1],
                "alternate_phone": crow[2],
                "residential_address": crow[3],
                "city": crow[4],
                "country": crow[5],
                "emergency_contact_name": crow[6],
                "emergency_contact_phone": crow[7],
                "emergency_contact_relation": crow[8],
                "social_linkedin": crow[9],
                "social_x": crow[10],
                "dob": crow[11].isoformat() if crow[11] else None,
                "gender": crow[12],
                "version": int(crow[13]),
            }
            if crow is not None
            else {
                "personal_email": "",
                "phone": "",
                "alternate_phone": "",
                "residential_address": "",
                "city": "",
                "country": "",
                "emergency_contact_name": "",
                "emergency_contact_phone": "",
                "emergency_contact_relation": "",
                "social_linkedin": "",
                "social_x": "",
                "dob": None,
                "gender": "",
                "version": 1,
            }
        )

    payroll_payload: dict[str, Any] | None = None
    if show_payroll_identity:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT
                    national_id_last4, tax_identifier_masked, bank_name,
                    bank_account_last4, payroll_currency, base_salary_amount, pay_frequency, version
                FROM people_employee_sensitive_profile
                WHERE org_id = %s AND employee_id = %s
                """,
                (actor.org_id, employee_id),
            )
            prow = await cur.fetchone()
        if prow is not None:
            payroll_payload = {
                "national_id_last4": prow[0],
                "tax_identifier_masked": prow[1],
                "bank_name": prow[2],
                "bank_account_last4": prow[3],
                "payroll_currency": prow[4],
                "base_salary_amount": _format_decimal(prow[5]),
                "pay_frequency": prow[6],
                "version": int(prow[7]),
            }

    hr_compliance_payload: dict[str, Any] | None = None
    if show_hr_compliance:
        compliance_notes = ""
        if can_read_sensitive:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT compliance_notes FROM people_employee_sensitive_profile "
                    "WHERE org_id = %s AND employee_id = %s",
                    (actor.org_id, employee_id),
                )
                srow = await cur.fetchone()
            if srow:
                compliance_notes = srow[0]
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT item_key, title, category, status, waived_reason, updated_at
                FROM people_checklist_item
                WHERE org_id = %s AND employee_id = %s
                ORDER BY created_at ASC, item_key ASC
                """,
                (actor.org_id, employee_id),
            )
            checklist_rows = await cur.fetchall()
            await cur.execute(
                """
                SELECT policy_code, policy_title, policy_version, acknowledged_at
                FROM people_policy_acknowledgment
                WHERE org_id = %s AND employee_id = %s
                ORDER BY acknowledged_at DESC
                """,
                (actor.org_id, employee_id),
            )
            ack_rows = await cur.fetchall()
        hr_compliance_payload = {
            "termination_date": emp[15].isoformat() if emp[15] else None,
            "compliance_notes": compliance_notes if can_read_sensitive else None,
            "checklist": [
                {
                    "item_key": r[0],
                    "title": r[1],
                    "category": r[2],
                    "status": r[3],
                    "waived_reason": r[4],
                    "updated_at": r[5].isoformat(),
                }
                for r in checklist_rows
            ],
            "policy_acknowledgments": [
                {
                    "policy_code": r[0],
                    "policy_title": r[1],
                    "policy_version": r[2],
                    "acknowledged_at": r[3].isoformat(),
                }
                for r in ack_rows
            ],
        }

    assignments_payload: dict[str, Any] | None = None
    if show_assignments:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT
                    pe.id, pe.employment_type, pe.job_title,
                    pe.department_id, COALESCE(d.name, ''),
                    pe.team_id, COALESCE(t.name, ''),
                    pe.manager_membership_id, COALESCE(mu.full_name, ''),
                    pe.effective_from, pe.effective_to, pe.change_reason
                FROM people_employment pe
                LEFT JOIN tenancy_department d ON d.org_id = pe.org_id AND d.id = pe.department_id
                LEFT JOIN tenancy_team t ON t.org_id = pe.org_id AND t.id = pe.team_id
                LEFT JOIN tenancy_membership mm
                  ON mm.org_id = pe.org_id AND mm.id = pe.manager_membership_id
                LEFT JOIN identity_user mu ON mu.id = mm.user_id
                WHERE pe.org_id = %s AND pe.employee_id = %s
                ORDER BY pe.effective_from DESC
                LIMIT 20
                """,
                (actor.org_id, employee_id),
            )
            hist_rows = await cur.fetchall()
        assignments_payload = {
            "history": [
                {
                    "id": str(r[0]),
                    "employment_type": r[1],
                    "job_title": r[2],
                    "department_id": str(r[3]) if r[3] else None,
                    "department_name": r[4],
                    "team_id": str(r[5]) if r[5] else None,
                    "team_name": r[6],
                    "manager_membership_id": str(r[7]) if r[7] else None,
                    "manager_name": r[8],
                    "effective_from": r[9].isoformat(),
                    "effective_to": r[10].isoformat() if r[10] else None,
                    "change_reason": r[11],
                }
                for r in hist_rows
            ]
        }

    admin_payload: dict[str, Any] | None = None
    if show_admin_identity and subject_membership_id is not None:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT m.status, m.is_org_admin, u.mfa_enabled
                FROM tenancy_membership m
                JOIN identity_user u ON u.id = m.user_id
                WHERE m.org_id = %s AND m.id = %s
                """,
                (actor.org_id, subject_membership_id),
            )
            mrow = await cur.fetchone()
            await cur.execute(
                """
                SELECT rt.slug
                FROM tenancy_role_grant rg
                JOIN tenancy_role_version rv
                  ON rv.org_id = rg.org_id AND rv.id = rg.role_version_id
                JOIN tenancy_role_template rt
                  ON rt.org_id = rv.org_id AND rt.id = rv.role_template_id
                WHERE rg.org_id = %s
                  AND rg.membership_id = %s
                  AND rg.revoked_at IS NULL
                  AND rg.effective_from <= CURRENT_DATE
                  AND (rg.effective_to IS NULL OR rg.effective_to >= CURRENT_DATE)
                ORDER BY rt.slug ASC
                """,
                (actor.org_id, subject_membership_id),
            )
            rrows = await cur.fetchall()
        if mrow is not None:
            admin_payload = {
                "membership_id": str(subject_membership_id),
                "membership_status": mrow[0],
                "is_org_admin": bool(mrow[1]),
                "mfa_enabled": bool(mrow[2]),
                "role_slugs": [str(rr[0]) for rr in rrows],
            }

    if is_self:
        projection_tier = "self"
    elif can_read_sensitive:
        projection_tier = "hr"
    elif can_read_payroll:
        projection_tier = "finance"
    elif can_read_admin:
        projection_tier = "admin_identity"
    else:
        projection_tier = "team_safe"

    visible_sections = ["work"]
    if show_contact:
        visible_sections.append("contact")
    if show_assignments:
        visible_sections.append("assignments")
    if show_hr_compliance:
        visible_sections.append("hr_compliance")
    if show_payroll_identity:
        visible_sections.append("payroll_identity")
    if show_admin_identity:
        visible_sections.append("admin_identity")

    can_edit_own_contact = is_self and authorize_action(
        actor, "employees.profile.write", subject_membership_id=subject_membership_id
    )
    can_manage_assignments = authorize_action(actor, "employees.onboarding.manage") or (
        actor.capabilities.get("employees.profile.write") == "org"
    )
    can_read_documents = is_self or can_read_sensitive or can_read_payroll

    detail = {
        "id": str(emp[0]),
        "employee_number": emp[2],
        "full_name": emp[3],
        "preferred_name": emp[4],
        "work_email": emp[5],
        "job_title": emp[6],
        "department_id": str(emp[7]) if emp[7] else None,
        "department_name": emp[8],
        "primary_team_id": str(emp[9]) if emp[9] else None,
        "primary_team_name": emp[10],
        "work_model": emp[11],
        "employment_type": emp[12],
        "status": emp[13],
        "hire_date": emp[14].isoformat(),
        "location": emp[16],
        "avatar_file_id": str(emp[17]) if emp[17] else None,
        "is_self": is_self,
        "version": int(emp[18]),
        "updated_at": emp[19].isoformat() if isinstance(emp[19], datetime) else str(emp[19]),
        "projection_tier": projection_tier,
        "visible_sections": visible_sections,
        "allowed_actions": {
            "edit_contact": bool(can_edit_own_contact),
            "edit_assignment": bool(can_manage_assignments),
            "acknowledge_policy": bool(is_self or can_read_sensitive),
            "view_documents": bool(can_read_documents),
            "upload_document": bool(is_self or can_read_sensitive),
            "delete_document": bool(is_self or can_read_sensitive),
        },
        "contact": contact_payload,
        "assignments": assignments_payload,
        "hr_compliance": hr_compliance_payload,
        "payroll_identity": payroll_payload,
        "admin_identity": admin_payload,
    }
    scoped_read_cache.set(cache_key, detail)
    return detail
