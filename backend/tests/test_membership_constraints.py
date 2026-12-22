"""DB-backed integration tests for identity, tenant, and membership invariants."""

from __future__ import annotations

import uuid
from datetime import date

import psycopg
import pytest

from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from tests.db_helpers import cleanup_test_tenants


@pytest.mark.asyncio
async def test_membership_constraints_unique_and_cross_org_fk_rejected() -> None:
    """Enforce unique user/org membership, primary team uniqueness, and no cross-org edges."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    user_1 = uuid.uuid4()
    user_2 = uuid.uuid4()
    mem_a1 = uuid.uuid4()
    mem_b1 = uuid.uuid4()
    dept_b = uuid.uuid4()
    team_a1 = uuid.uuid4()
    team_a2 = uuid.uuid4()
    team_b1 = uuid.uuid4()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"org-a-{org_a.hex[:8]}", org_b, f"org-b-{org_b.hex[:8]}"),
                )
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'Alice Synth', 'hash', true, false, '', now(), now()), "
                    "(%s, %s, 'Bob Synth', 'hash', true, false, '', now(), now())",
                    (user_1, f"alice+{org_a.hex[:6]}@example.test",
                     user_2, f"bob+{org_a.hex[:6]}@example.test"),
                )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (mem_a1, org_a, user_1),
                )
                await conn.execute(
                    "INSERT INTO tenancy_team "
                    "(id, org_id, department_id, name, created_at, updated_at) VALUES "
                    "(%s, %s, NULL, 'Core', now(), now()), "
                    "(%s, %s, NULL, 'Platform', now(), now())",
                    (team_a1, org_a, team_a2, org_a),
                )
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (mem_b1, org_b, user_1),
                )
                await conn.execute(
                    "INSERT INTO tenancy_department "
                    "(id, org_id, name, code, created_at, updated_at) "
                    "VALUES (%s, %s, 'Engineering', 'ENG', now(), now())",
                    (dept_b, org_b),
                )
                await conn.execute(
                    "INSERT INTO tenancy_team "
                    "(id, org_id, department_id, name, created_at, updated_at) "
                    "VALUES (%s, %s, %s, 'Ops', now(), now())",
                    (team_b1, org_b, dept_b),
                )
                await set_tenant_context(conn, org_id=org_a)

            # Duplicate case-insensitive user email must fail
            with pytest.raises(psycopg.errors.UniqueViolation):
                async with conn.transaction():
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                        "(%s, %s, 'Dup Email', 'hash', true, false, '', now(), now())",
                        (uuid.uuid4(), f"ALICE+{org_a.hex[:6]}@EXAMPLE.TEST"),
                    )

            # Duplicate (org_id, user_id) membership must fail
            with pytest.raises(psycopg.errors.UniqueViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_membership (id, org_id, user_id, status, "
                        "is_org_admin, version, created_at, updated_at) VALUES "
                        "(%s, %s, %s, 'active', false, 1, now(), now())",
                        (uuid.uuid4(), org_a, user_1),
                    )

            # Cross-org Team -> Department edge must fail composite FK
            with pytest.raises(psycopg.errors.ForeignKeyViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_team (id, org_id, department_id, name, "
                        "created_at, updated_at) VALUES (%s, %s, %s, 'Cross', now(), now())",
                        (uuid.uuid4(), org_a, dept_b),
                    )

            # Cross-org TeamAssignment (org_a member + org_b team) must fail composite FK
            with pytest.raises(psycopg.errors.ForeignKeyViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_team_assignment "
                        "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                        "created_at, updated_at) VALUES (%s, %s, %s, %s, true, %s, now(), now())",
                        (uuid.uuid4(), org_a, mem_a1, team_b1, date(2026, 1, 1)),
                    )

            # Primary team uniqueness: first active primary succeeds; second active primary fails;
            # secondary (is_primary=false) succeeds
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_team_assignment "
                    "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                    "created_at, updated_at) VALUES (%s, %s, %s, %s, true, %s, now(), now())",
                    (uuid.uuid4(), org_a, mem_a1, team_a1, date(2026, 1, 1)),
                )
            with pytest.raises(psycopg.errors.UniqueViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_team_assignment "
                        "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                        "created_at, updated_at) VALUES (%s, %s, %s, %s, true, %s, now(), now())",
                        (uuid.uuid4(), org_a, mem_a1, team_a2, date(2026, 2, 1)),
                    )
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_team_assignment "
                    "(id, org_id, membership_id, team_id, is_primary, effective_from, "
                    "created_at, updated_at) VALUES (%s, %s, %s, %s, false, %s, now(), now())",
                    (uuid.uuid4(), org_a, mem_a1, team_a2, date(2026, 2, 1)),
                )
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], [user_1, user_2])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_membership_constraints_supervision_acyclic_and_last_admin_guard() -> None:
    """Block self/cyclic supervision, cross-org supervision, and removing the last org admin."""
    org_a = uuid.uuid4()
    org_b = uuid.uuid4()
    users = [uuid.uuid4() for _ in range(4)]
    m_admin1, m_admin2, m_lead, m_emp = [uuid.uuid4() for _ in range(4)]
    m_other_org = uuid.uuid4()

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES "
                    "(%s, %s, 'Org A', 'active', 'UTC', now(), now()), "
                    "(%s, %s, 'Org B', 'active', 'UTC', now(), now())",
                    (org_a, f"org-sa-{org_a.hex[:8]}", org_b, f"org-sb-{org_b.hex[:8]}"),
                )
                for idx, uid in enumerate(users):
                    await conn.execute(
                        "INSERT INTO identity_user (id, email, full_name, password_hash, "
                        "is_active, mfa_enabled, mfa_secret, created_at, updated_at) "
                        "VALUES (%s, %s, %s, 'hash', true, false, '', now(), now())",
                        (uid, f"u{idx}+{org_a.hex[:6]}@example.test", f"User {idx}"),
                    )
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now()), "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (
                        m_admin1, org_a, users[0],
                        m_admin2, org_a, users[1],
                        m_lead, org_a, users[2],
                        m_emp, org_a, users[3],
                    ),
                )
                await set_tenant_context(conn, org_id=org_b)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', true, 1, now(), now())",
                    (m_other_org, org_b, users[0]),
                )

            # Last-admin guard: revoking or demoting the only active admin fails
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE tenancy_membership SET is_org_admin = false WHERE id = %s",
                        (m_admin1,),
                    )
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "UPDATE tenancy_membership SET status = 'revoked' WHERE id = %s",
                        (m_admin1,),
                    )

            # Promote m_admin2, then demoting m_admin1 succeeds
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "UPDATE tenancy_membership SET is_org_admin = true WHERE id = %s",
                    (m_admin2,),
                )
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "UPDATE tenancy_membership SET is_org_admin = false WHERE id = %s",
                    (m_admin1,),
                )

            # Self-supervision blocked
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_supervision_assignment "
                        "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                        "effective_from, created_at, updated_at) "
                        "VALUES (%s, %s, %s, %s, %s, now(), now())",
                        (uuid.uuid4(), org_a, m_lead, m_lead, date(2026, 1, 1)),
                    )

            # Cross-org supervision blocked
            with pytest.raises(psycopg.errors.ForeignKeyViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_supervision_assignment "
                        "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                        "effective_from, created_at, updated_at) "
                        "VALUES (%s, %s, %s, %s, %s, now(), now())",
                        (uuid.uuid4(), org_a, m_other_org, m_emp, date(2026, 1, 1)),
                    )

            # Valid DAG: m_admin2 -> m_lead -> m_emp
            async with conn.transaction():
                await set_tenant_context(conn, org_id=org_a)
                await conn.execute(
                    "INSERT INTO tenancy_supervision_assignment "
                    "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                    "effective_from, created_at, updated_at) VALUES "
                    "(%s, %s, %s, %s, %s, now(), now()), "
                    "(%s, %s, %s, %s, %s, now(), now())",
                    (
                        uuid.uuid4(), org_a, m_admin2, m_lead, date(2026, 1, 1),
                        uuid.uuid4(), org_a, m_lead, m_emp, date(2026, 1, 1),
                    ),
                )

            # 3-node cycle m_emp -> m_admin2 must fail
            with pytest.raises(psycopg.errors.CheckViolation):
                async with conn.transaction():
                    await set_tenant_context(conn, org_id=org_a)
                    await conn.execute(
                        "INSERT INTO tenancy_supervision_assignment "
                        "(id, org_id, supervisor_membership_id, subordinate_membership_id, "
                        "effective_from, created_at, updated_at) "
                        "VALUES (%s, %s, %s, %s, %s, now(), now())",
                        (uuid.uuid4(), org_a, m_emp, m_admin2, date(2026, 1, 2)),
                    )
    finally:
        async with acquire_connection() as conn:
            await cleanup_test_tenants(conn, [org_a, org_b], users)
        await close_loop_pools()
