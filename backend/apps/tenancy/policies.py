"""Default-deny authorization policy engine and effective capability loader."""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime

from psycopg import AsyncConnection

from apps.platform.db import set_tenant_context

SCOPE_RANK: dict[str, int] = {
    "none": 0,
    "self": 1,
    "assigned_juniors": 2,
    "team": 3,
    "org": 4,
}

CAPABILITY_CATALOG: frozenset[str] = frozenset(
    {
        "dashboard.employee.view",
        "dashboard.senior.view",
        "dashboard.team_lead.view",
        "dashboard.hr.view",
        "dashboard.finance.view",
        "dashboard.admin.view",
        "employees.directory.read",
        "employees.profile.read",
        "employees.profile.write",
        "employees.sensitive.read",
        "employees.onboarding.manage",
        "attendance.read",
        "attendance.request",
        "attendance.review",
        "leave.read",
        "leave.request",
        "leave.review",
        "performance.read",
        "performance.review",
        "performance.cycle.manage",
        "recruitment.read",
        "recruitment.manage",
        "compensation.own.read",
        "compensation.proposals.write",
        "compensation.payroll.manage",
        "compensation.claims.review",
        "compensation.loans.manage",
        "reports.finance.read",
        "audit.finance.read",
        "audit.admin.read",
        "admin.roles.manage",
        "admin.org_settings.manage",
        "admin.billing.manage",
        "admin.invites.manage",
    }
)

# Approved Phase 0 role presets (no implicit grants at runtime; must be explicitly granted).
DEFAULT_ROLE_PRESETS: dict[str, tuple[str, dict[str, str], dict[str, str]]] = {
    "employee": (
        "Employee",
        {
            "dashboard.employee.view": "self",
            "employees.profile.read": "self",
            "employees.profile.write": "self",
            "attendance.read": "self",
            "attendance.request": "self",
            "leave.read": "self",
            "leave.request": "self",
            "performance.read": "self",
            "compensation.own.read": "self",
        },
        {},
    ),
    "senior": (
        "Senior",
        {
            "dashboard.employee.view": "self",
            "dashboard.senior.view": "assigned_juniors",
            "employees.directory.read": "assigned_juniors",
            "employees.profile.read": "assigned_juniors",
            "employees.profile.write": "self",
            "attendance.read": "assigned_juniors",
            "attendance.request": "self",
            "leave.read": "assigned_juniors",
            "leave.request": "self",
            "performance.read": "assigned_juniors",
            "performance.review": "assigned_juniors",
            "compensation.own.read": "self",
        },
        {},
    ),
    "team_lead": (
        "Team Lead",
        {
            "dashboard.employee.view": "self",
            "dashboard.team_lead.view": "team",
            "employees.directory.read": "team",
            "employees.profile.read": "team",
            "employees.profile.write": "self",
            "attendance.read": "team",
            "attendance.request": "self",
            "attendance.review": "team",
            "leave.read": "team",
            "leave.request": "self",
            "leave.review": "team",
            "performance.read": "team",
            "performance.review": "team",
            "compensation.own.read": "self",
        },
        {},
    ),
    "hr_manager": (
        "HR Manager",
        {
            "dashboard.employee.view": "self",
            "dashboard.hr.view": "org",
            "employees.directory.read": "org",
            "employees.profile.read": "org",
            "employees.profile.write": "org",
            "employees.sensitive.read": "org",
            "employees.onboarding.manage": "org",
            "attendance.read": "org",
            "attendance.request": "self",
            "attendance.review": "org",
            "leave.read": "org",
            "leave.request": "self",
            "leave.review": "org",
            "performance.read": "org",
            "performance.review": "org",
            "performance.cycle.manage": "org",
            "recruitment.read": "org",
            "recruitment.manage": "org",
            "compensation.own.read": "self",
            "compensation.proposals.write": "org",
            "admin.invites.manage": "org",
        },
        {
            "employees.directory.read": "org",
            "employees.onboarding.manage": "org",
            "attendance.read": "org",
            "attendance.review": "org",
            "leave.read": "org",
            "leave.review": "org",
            "recruitment.read": "org",
            "recruitment.manage": "org",
        },
    ),
    "finance_manager": (
        "Finance Manager",
        {
            "dashboard.employee.view": "self",
            "dashboard.finance.view": "org",
            "employees.directory.read": "org",
            "employees.profile.read": "self",
            "employees.profile.write": "self",
            "attendance.read": "self",
            "attendance.request": "self",
            "leave.read": "self",
            "leave.request": "self",
            "compensation.own.read": "self",
            "compensation.proposals.write": "org",
            "compensation.payroll.manage": "org",
            "compensation.claims.review": "org",
            "compensation.loans.manage": "org",
            "reports.finance.read": "org",
            "audit.finance.read": "org",
        },
        {
            "compensation.payroll.manage": "org",
            "compensation.claims.review": "org",
            "compensation.loans.manage": "org",
            "reports.finance.read": "org",
        },
    ),
    "system_admin": (
        "System Admin",
        {
            "dashboard.admin.view": "org",
            "employees.directory.read": "org",
            "employees.profile.read": "self",
            "employees.profile.write": "self",
            "compensation.own.read": "self",
            "audit.admin.read": "org",
            "admin.roles.manage": "org",
            "admin.org_settings.manage": "org",
            "admin.billing.manage": "org",
            "admin.invites.manage": "org",
        },
        {
            "dashboard.admin.view": "org",
            "employees.directory.read": "org",
            "audit.admin.read": "org",
            "admin.roles.manage": "org",
            "admin.org_settings.manage": "org",
            "admin.billing.manage": "org",
            "admin.invites.manage": "org",
        },
    ),
}


@dataclass(frozen=True, slots=True)
class ActorContext:
    org_id: uuid.UUID
    user_id: uuid.UUID
    membership_id: uuid.UUID
    is_org_admin: bool
    capabilities: dict[str, str]
    delegation_ceilings: dict[str, str]
    team_ids: frozenset[uuid.UUID]
    junior_membership_ids: frozenset[uuid.UUID]


def max_scope(a: str | None, b: str | None) -> str:
    """Return the broader scope between a and b according to SCOPE_RANK."""
    scope_a = a if a in SCOPE_RANK else "none"
    scope_b = b if b in SCOPE_RANK else "none"
    return scope_a if SCOPE_RANK[scope_a] >= SCOPE_RANK[scope_b] else scope_b


def scope_within_ceiling(requested_scope: str, ceiling_scope: str | None) -> bool:
    """Return True if requested_scope is valid and <= ceiling_scope."""
    if requested_scope not in SCOPE_RANK or requested_scope == "none":
        return False
    if ceiling_scope not in SCOPE_RANK:
        return False
    return SCOPE_RANK[requested_scope] <= SCOPE_RANK[ceiling_scope]


async def seed_default_role_templates(
    conn: AsyncConnection,
    org_id: uuid.UUID,
) -> dict[str, uuid.UUID]:
    """Seed the six baseline role templates and version 1 for an organization."""
    await set_tenant_context(conn, org_id=org_id)
    version_ids: dict[str, uuid.UUID] = {}
    for slug, (name, caps, ceilings) in DEFAULT_ROLE_PRESETS.items():
        tmpl_id = uuid.uuid4()
        ver_id = uuid.uuid4()
        await conn.execute(
            """
            INSERT INTO tenancy_role_template (
                id, org_id, slug, name, is_system, parent_template_id, created_at, updated_at
            )
            VALUES (%s, %s, %s, %s, true, NULL, now(), now())
            ON CONFLICT (org_id, slug) DO NOTHING
            """,
            (tmpl_id, org_id, slug, name),
        )
        async with conn.cursor() as cur:
            await cur.execute(
                "SELECT id FROM tenancy_role_template WHERE org_id = %s AND slug = %s",
                (org_id, slug),
            )
            row = await cur.fetchone()
        assert row is not None
        actual_tmpl_id = row[0]
        await conn.execute(
            """
            INSERT INTO tenancy_role_version (
                id, org_id, role_template_id, version_number,
                capabilities, delegation_ceiling, created_at
            )
            VALUES (%s, %s, %s, 1, %s::jsonb, %s::jsonb, now())
            ON CONFLICT (org_id, role_template_id, version_number) DO NOTHING
            """,
            (ver_id, org_id, actual_tmpl_id, json.dumps(caps), json.dumps(ceilings)),
        )
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT id FROM tenancy_role_version
                WHERE org_id = %s AND role_template_id = %s AND version_number = 1
                """,
                (org_id, actual_tmpl_id),
            )
            vrow = await cur.fetchone()
        assert vrow is not None
        version_ids[slug] = vrow[0]
    return version_ids


async def load_effective_actor_context(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    user_id: uuid.UUID,
    as_of_date: date | None = None,
) -> ActorContext | None:
    """Resolve active membership, effective capabilities, teams, and supervised juniors."""
    effective_day = as_of_date or datetime.now(UTC).date()
    await set_tenant_context(conn, org_id=org_id, actor_id=user_id)

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT m.id, m.is_org_admin
            FROM tenancy_membership m
            JOIN tenancy_organization o ON o.id = m.org_id
            WHERE m.org_id = %s
              AND m.user_id = %s
              AND m.status = 'active'
              AND o.status = 'active'
            """,
            (org_id, user_id),
        )
        m_row = await cur.fetchone()
    if m_row is None:
        return None

    membership_id, is_org_admin = m_row
    capabilities: dict[str, str] = {}
    ceilings: dict[str, str] = {}

    # 1. Active RoleGrants -> RoleVersion capabilities + delegation ceilings
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT rv.capabilities, rv.delegation_ceiling
            FROM tenancy_role_grant rg
            JOIN tenancy_role_version rv
              ON rv.org_id = rg.org_id AND rv.id = rg.role_version_id
            WHERE rg.org_id = %s
              AND rg.membership_id = %s
              AND rg.revoked_at IS NULL
              AND rg.effective_from <= %s
              AND (rg.effective_to IS NULL OR rg.effective_to >= %s)
            """,
            (org_id, membership_id, effective_day, effective_day),
        )
        role_rows = await cur.fetchall()

    for caps_raw, ceil_raw in role_rows:
        caps_dict = caps_raw if isinstance(caps_raw, dict) else json.loads(caps_raw or "{}")
        for cap, scope in caps_dict.items():
            if cap in CAPABILITY_CATALOG and scope in SCOPE_RANK and scope != "none":
                capabilities[cap] = max_scope(capabilities.get(cap), scope)

        ceil_dict = ceil_raw if isinstance(ceil_raw, dict) else json.loads(ceil_raw or "{}")
        for cap, scope in ceil_dict.items():
            if cap in CAPABILITY_CATALOG and scope in SCOPE_RANK and scope != "none":
                ceilings[cap] = max_scope(ceilings.get(cap), scope)

    # 2. Active explicit CapabilityGrants
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT capability, scope
            FROM tenancy_capability_grant
            WHERE org_id = %s
              AND membership_id = %s
              AND revoked_at IS NULL
              AND effective_from <= %s
              AND (effective_to IS NULL OR effective_to >= %s)
            """,
            (org_id, membership_id, effective_day, effective_day),
        )
        cap_rows = await cur.fetchall()

    for cap, scope in cap_rows:
        if cap in CAPABILITY_CATALOG and scope in SCOPE_RANK and scope != "none":
            capabilities[cap] = max_scope(capabilities.get(cap), scope)

    # 3. Active TeamAssignments
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT team_id
            FROM tenancy_team_assignment
            WHERE org_id = %s
              AND membership_id = %s
              AND effective_from <= %s
              AND (effective_to IS NULL OR effective_to >= %s)
            """,
            (org_id, membership_id, effective_day, effective_day),
        )
        team_ids = frozenset(r[0] for r in await cur.fetchall())

    # 4. Active SupervisionAssignments (actor as supervisor)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT subordinate_membership_id
            FROM tenancy_supervision_assignment
            WHERE org_id = %s
              AND supervisor_membership_id = %s
              AND effective_from <= %s
              AND (effective_to IS NULL OR effective_to >= %s)
            """,
            (org_id, membership_id, effective_day, effective_day),
        )
        junior_ids = frozenset(r[0] for r in await cur.fetchall())

    return ActorContext(
        org_id=org_id,
        user_id=user_id,
        membership_id=membership_id,
        is_org_admin=bool(is_org_admin),
        capabilities=capabilities,
        delegation_ceilings=ceilings,
        team_ids=team_ids,
        junior_membership_ids=junior_ids,
    )


def authorize_action(
    actor: ActorContext,
    capability: str,
    *,
    subject_membership_id: uuid.UUID | None = None,
    subject_team_ids: frozenset[uuid.UUID] | tuple[uuid.UUID, ...] = (),
    is_approval: bool = False,
) -> bool:
    """Default-deny capability and scope evaluator with self-approval prohibition."""
    if capability not in CAPABILITY_CATALOG:
        return False

    if is_approval and subject_membership_id is not None:
        if subject_membership_id == actor.membership_id:
            return False

    granted_scope = actor.capabilities.get(capability, "none")
    if granted_scope == "none":
        return False

    if granted_scope == "org":
        return True

    if subject_membership_id is None:
        # Org-wide action without subject requires org scope (already checked above).
        return False

    if subject_membership_id == actor.membership_id:
        return True

    if granted_scope == "team":
        return bool(actor.team_ids.intersection(subject_team_ids))

    if granted_scope == "assigned_juniors":
        return subject_membership_id in actor.junior_membership_ids

    return False
