"""Seed synthetic two-tenant fixtures in local PostgreSQL for Phase 1 & 2 E2E/browser checks."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from apps.identity.mfa import compute_totp, generate_totp_secret  # noqa: E402
from apps.identity.security import hash_password  # noqa: E402
from apps.platform.cache import (  # noqa: E402
    bump_collab_epoch,
    bump_hiring_epoch,
    bump_people_epoch,
    bump_reviews_epoch,
    bump_time_epoch,
)
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context  # noqa: E402
from apps.tenancy.policies import seed_default_role_templates  # noqa: E402
from apps.timekeeping.services import seed_default_shift_and_leave_policies  # noqa: E402

E2E_ORG_A = uuid.UUID("11111111-1111-4111-8111-111111111111")
E2E_ORG_B = uuid.UUID("22222222-2222-4222-8222-222222222222")

E2E_ADMIN_USER = uuid.UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
E2E_EMP_USER = uuid.UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
E2E_FIN_USER = uuid.UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc")
E2E_HR_USER = uuid.UUID("dddddddd-dddd-4ddd-8ddd-dddddddddddd")
E2E_LEAD_USER = uuid.UUID("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee")
E2E_SENIOR_USER = uuid.UUID("ffffffff-ffff-4fff-8fff-ffffffffffff")
E2E_EMP2_USER = uuid.UUID("99999999-9999-4999-8999-999999999999")
E2E_BETA_USER = uuid.UUID("88888888-8888-4888-8888-888888888888")

E2E_DEPT_ENG = uuid.UUID("11111111-aaaa-4111-8111-111111111111")
E2E_DEPT_FIN = uuid.UUID("11111111-bbbb-4111-8111-111111111111")
E2E_TEAM_CORE = uuid.UUID("11111111-cccc-4111-8111-111111111111")
E2E_TEAM_TREASURY = uuid.UUID("11111111-dddd-4111-8111-111111111111")

E2E_PASSWORD = "Phase1SynthPassword!2026"


async def main() -> None:
    pw_hash = await hash_password(E2E_PASSWORD)
    totp_secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
    if len(totp_secret) < 16:
        totp_secret = generate_totp_secret()
    today = datetime.now(UTC).date()

    async with acquire_connection() as conn:
        async with conn.transaction():
            await conn.execute(
                """
                INSERT INTO tenancy_organization (
                    id, slug, name, status, timezone, created_at, updated_at
                )
                VALUES
                    (%s, 'e2e-org-alpha', 'Org Alpha Synthetic', 'active', 'UTC', now(), now()),
                    (%s, 'e2e-org-beta', 'Org Beta Synthetic', 'active', 'UTC', now(), now())
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, status = 'active'
                """,
                (E2E_ORG_A, E2E_ORG_B),
            )
            vers_a = await seed_default_role_templates(conn, E2E_ORG_A)
            vers_b = await seed_default_role_templates(conn, E2E_ORG_B)

            users = [
                (
                    E2E_ADMIN_USER,
                    "admin.e2e@example.com",
                    "Admin Synth",
                    True,
                    totp_secret,
                    E2E_ORG_A,
                ),
                (E2E_EMP_USER, "emp.e2e@example.com", "Employee Synth", False, "", E2E_ORG_A),
                (E2E_FIN_USER, "fin.e2e@example.com", "Finance Synth", False, "", E2E_ORG_A),
                (E2E_HR_USER, "hr.e2e@example.com", "HR Synth", False, "", E2E_ORG_A),
                (E2E_LEAD_USER, "lead.e2e@example.com", "Lead Synth", False, "", E2E_ORG_A),
                (E2E_SENIOR_USER, "senior.e2e@example.com", "Senior Synth", False, "", E2E_ORG_A),
                (E2E_EMP2_USER, "emp2.e2e@example.com", "Treasury Coworker", False, "", E2E_ORG_A),
                (E2E_BETA_USER, "beta.e2e@example.com", "Beta Only HR", False, "", E2E_ORG_B),
            ]
            for uid, email, name, mfa_on, sec, default_org in users:
                await conn.execute(
                    """
                    INSERT INTO identity_user (
                        id, email, full_name, password_hash, is_active,
                        mfa_enabled, mfa_secret, last_org_id, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, true, %s, %s, %s, now(), now())
                    ON CONFLICT (id) DO UPDATE
                    SET password_hash = EXCLUDED.password_hash,
                        is_active = true,
                        mfa_enabled = EXCLUDED.mfa_enabled,
                        mfa_secret = EXCLUDED.mfa_secret,
                        last_org_id = EXCLUDED.last_org_id,
                        updated_at = now()
                    """,
                    (uid, email, name, pw_hash, mfa_on, sec, default_org),
                )

            await set_tenant_context(conn, org_id=E2E_ORG_A)
            await conn.execute(
                """
                INSERT INTO tenancy_department (id, org_id, name, code, created_at, updated_at)
                VALUES
                    (%s, %s, 'Engineering', 'ENG', now(), now()),
                    (%s, %s, 'Finance', 'FIN', now(), now())
                ON CONFLICT (org_id, name) DO NOTHING
                """,
                (E2E_DEPT_ENG, E2E_ORG_A, E2E_DEPT_FIN, E2E_ORG_A),
            )
            await conn.execute(
                """
                INSERT INTO tenancy_team (
                    id, org_id, department_id, name, created_at, updated_at
                )
                VALUES
                    (%s, %s, %s, 'Core Platform', now(), now()),
                    (%s, %s, %s, 'Treasury Ops', now(), now())
                ON CONFLICT (org_id, name) DO NOTHING
                """,
                (
                    E2E_TEAM_CORE,
                    E2E_ORG_A,
                    E2E_DEPT_ENG,
                    E2E_TEAM_TREASURY,
                    E2E_ORG_A,
                    E2E_DEPT_FIN,
                ),
            )

            alpha_actors = [
                (
                    uuid.UUID("a1111111-1111-4111-8111-111111111111"),
                    E2E_ADMIN_USER,
                    True,
                    "system_admin",
                    "EMP-E2E-001",
                    "Admin Synth",
                    "admin.e2e@example.com",
                    "System Administrator",
                    E2E_DEPT_ENG,
                    E2E_TEAM_CORE,
                    uuid.UUID("11111111-0001-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("b1111111-1111-4111-8111-111111111111"),
                    E2E_EMP_USER,
                    False,
                    "employee",
                    "EMP-E2E-002",
                    "Employee Synth",
                    "emp.e2e@example.com",
                    "Product Designer",
                    E2E_DEPT_ENG,
                    E2E_TEAM_CORE,
                    uuid.UUID("11111111-0002-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("c1111111-1111-4111-8111-111111111111"),
                    E2E_FIN_USER,
                    False,
                    "finance_manager",
                    "EMP-E2E-003",
                    "Finance Synth",
                    "fin.e2e@example.com",
                    "Finance Manager",
                    E2E_DEPT_FIN,
                    E2E_TEAM_TREASURY,
                    uuid.UUID("11111111-0003-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("d1111111-1111-4111-8111-111111111111"),
                    E2E_HR_USER,
                    False,
                    "hr_manager",
                    "EMP-E2E-004",
                    "HR Synth",
                    "hr.e2e@example.com",
                    "HR Manager",
                    E2E_DEPT_ENG,
                    E2E_TEAM_CORE,
                    uuid.UUID("11111111-0004-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("e1111111-1111-4111-8111-111111111111"),
                    E2E_LEAD_USER,
                    False,
                    "team_lead",
                    "EMP-E2E-005",
                    "Lead Synth",
                    "lead.e2e@example.com",
                    "Engineering Lead",
                    E2E_DEPT_ENG,
                    E2E_TEAM_CORE,
                    uuid.UUID("11111111-0005-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("f1111111-1111-4111-8111-111111111111"),
                    E2E_SENIOR_USER,
                    False,
                    "senior",
                    "EMP-E2E-006",
                    "Senior Synth",
                    "senior.e2e@example.com",
                    "Senior Engineer",
                    E2E_DEPT_ENG,
                    E2E_TEAM_CORE,
                    uuid.UUID("11111111-0006-4111-8111-111111111111"),
                ),
                (
                    uuid.UUID("91111111-1111-4111-8111-111111111111"),
                    E2E_EMP2_USER,
                    False,
                    "employee",
                    "EMP-E2E-007",
                    "Treasury Coworker",
                    "emp2.e2e@example.com",
                    "Treasury Analyst",
                    E2E_DEPT_FIN,
                    E2E_TEAM_TREASURY,
                    uuid.UUID("11111111-0007-4111-8111-111111111111"),
                ),
            ]

            emp_mem_map: dict[str, uuid.UUID] = {}
            for (
                mid,
                uid,
                is_adm,
                role_slug,
                emp_num,
                fname,
                wemail,
                title,
                did,
                tid,
                eid,
            ) in alpha_actors:
                await conn.execute(
                    """
                    INSERT INTO tenancy_membership (
                        id, org_id, user_id, status, is_org_admin, version, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, 'active', %s, 1, now(), now())
                    ON CONFLICT (org_id, user_id) DO UPDATE
                    SET status = 'active', is_org_admin = EXCLUDED.is_org_admin
                    """,
                    (mid, E2E_ORG_A, uid, is_adm),
                )
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT id FROM tenancy_membership WHERE org_id = %s AND user_id = %s",
                        (E2E_ORG_A, uid),
                    )
                    actual_mid = (await cur.fetchone())[0]  # type: ignore[index]
                    emp_mem_map[emp_num] = actual_mid
                    await cur.execute(
                        "SELECT 1 FROM tenancy_role_grant "
                        "WHERE org_id = %s AND membership_id = %s AND role_version_id = %s "
                        "AND revoked_at IS NULL",
                        (E2E_ORG_A, actual_mid, vers_a[role_slug]),
                    )
                    if await cur.fetchone() is None:
                        await conn.execute(
                            """
                            INSERT INTO tenancy_role_grant (
                                id, org_id, membership_id, role_version_id,
                                effective_from, created_at
                            )
                            VALUES (%s, %s, %s, %s, %s, now())
                            """,
                            (uuid.uuid4(), E2E_ORG_A, actual_mid, vers_a[role_slug], today),
                        )

                    await cur.execute(
                        "SELECT id FROM tenancy_team_assignment "
                        "WHERE org_id = %s AND membership_id = %s AND is_primary = true "
                        "AND effective_to IS NULL",
                        (E2E_ORG_A, actual_mid),
                    )
                    if await cur.fetchone() is None:
                        await conn.execute(
                            """
                            INSERT INTO tenancy_team_assignment (
                                id, org_id, membership_id, team_id, is_primary,
                                effective_from, created_at, updated_at
                            )
                            VALUES (%s, %s, %s, %s, true, %s, now(), now())
                            """,
                            (uuid.uuid4(), E2E_ORG_A, actual_mid, tid, today),
                        )

                await conn.execute(
                    """
                    INSERT INTO people_employee (
                        id, org_id, membership_id, employee_number, full_name, preferred_name,
                        work_email, job_title, department_id, primary_team_id,
                        work_model, employment_type, status, hire_date, location,
                        version, created_at, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, '', %s, %s, %s, %s,
                        'hybrid', 'full_time', 'active', '2026-01-15', 'San Francisco',
                        1, now(), now()
                    )
                    ON CONFLICT (org_id, employee_number) DO UPDATE
                    SET membership_id = EXCLUDED.membership_id,
                        full_name = EXCLUDED.full_name,
                        job_title = EXCLUDED.job_title
                    """,
                    (eid, E2E_ORG_A, actual_mid, emp_num, fname, wemail, title, did, tid),
                )
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT id FROM people_employee WHERE org_id = %s AND employee_number = %s",
                        (E2E_ORG_A, emp_num),
                    )
                    actual_eid = (await cur.fetchone())[0]  # type: ignore[index]

                await conn.execute(
                    """
                    INSERT INTO people_employee_contact (
                        id, org_id, employee_id, personal_email, phone, alternate_phone,
                        residential_address, city, country, emergency_contact_name,
                        emergency_contact_phone, emergency_contact_relation,
                        social_linkedin, social_x, gender, version, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, '+1-555-0142', '', '500 Market St', 'San Francisco',
                        'USA', 'Pat Synth', '+1-555-0199', 'Partner', '', '',
                        'prefer_not_to_say', 1, now()
                    )
                    ON CONFLICT (org_id, employee_id) DO UPDATE
                    SET phone = EXCLUDED.phone
                    """,
                    (
                        uuid.uuid4(),
                        E2E_ORG_A,
                        actual_eid,
                        f"personal.{emp_num.lower()}@example.com",
                    ),
                )
                await conn.execute(
                    """
                    INSERT INTO people_employee_sensitive_profile (
                        id, org_id, employee_id, national_id_last4, tax_identifier_masked,
                        bank_name, bank_account_last4, payroll_currency, base_salary_amount,
                        pay_frequency, compliance_notes, version, updated_at
                    )
                    VALUES (
                        %s, %s, %s, '4455', '***-**-4455', 'Synth Credit Union', '9012',
                        'USD', 112000.000000, 'monthly', 'E2E HR verified', 1, now()
                    )
                    ON CONFLICT (org_id, employee_id) DO NOTHING
                    """,
                    (uuid.uuid4(), E2E_ORG_A, actual_eid),
                )

            # Active supervision: Senior Synth -> Employee Synth
            await conn.execute(
                """
                INSERT INTO tenancy_supervision_assignment (
                    id, org_id, supervisor_membership_id, subordinate_membership_id,
                    effective_from, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, now(), now())
                ON CONFLICT DO NOTHING
                """,
                (
                    uuid.uuid4(),
                    E2E_ORG_A,
                    emp_mem_map["EMP-E2E-006"],
                    emp_mem_map["EMP-E2E-002"],
                    today,
                ),
            )
            await bump_people_epoch(conn, E2E_ORG_A)

            # Phase 3 synthetic Timekeeping + Collaboration seeds (idempotent)
            from datetime import timedelta

            _shift_id, policy_ids = await seed_default_shift_and_leave_policies(
                conn, org_id=E2E_ORG_A
            )
            emp2_eid = uuid.UUID("11111111-0002-4111-8111-111111111111")
            emp7_eid = uuid.UUID("11111111-0007-4111-8111-111111111111")
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT id FROM people_employee "
                    "WHERE org_id = %s AND employee_number = 'EMP-E2E-002'",
                    (E2E_ORG_A,),
                )
                r2 = await cur.fetchone()
                if r2:
                    emp2_eid = r2[0]
                await cur.execute(
                    "SELECT id FROM people_employee "
                    "WHERE org_id = %s AND employee_number = 'EMP-E2E-007'",
                    (E2E_ORG_A,),
                )
                r7 = await cur.fetchone()
                if r7:
                    emp7_eid = r7[0]

            for seed_eid, src_tag in [(emp2_eid, "e2e-init-2"), (emp7_eid, "e2e-init-7")]:
                await conn.execute(
                    """
                    INSERT INTO time_leave_ledger_entry (
                        id, org_id, employee_id, leave_type, entry_kind, delta_days,
                        source_type, source_id, note, created_at
                    )
                    VALUES (%s, %s, %s, 'annual', 'accrual', 20.00, 'accrual', %s,
                            'E2E annual allowance', now())
                    ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
                    """,
                    (uuid.uuid4(), E2E_ORG_A, seed_eid, src_tag),
                )

            lr_emp2 = uuid.UUID("31111111-0002-4111-8111-111111111111")
            lr_emp7 = uuid.UUID("31111111-0007-4111-8111-111111111111")
            d_s = today + timedelta(days=14)
            while d_s.weekday() >= 5:
                d_s += timedelta(days=1)
            for lrid, seed_eid, mkey, reason_txt in [
                (
                    lr_emp2,
                    emp2_eid,
                    "EMP-E2E-002",
                    "Confidential family medical appointment",
                ),
                (
                    lr_emp7,
                    emp7_eid,
                    "EMP-E2E-007",
                    "Treasury offsite travel",
                ),
            ]:
                await conn.execute(
                    """
                    INSERT INTO time_leave_request (
                        id, org_id, employee_id, requester_membership_id, leave_policy_version_id,
                        leave_type, start_date, end_date, portion, requested_days,
                        reason, status, decision_note, version, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, 'annual', %s, %s, 'full_day', 1.00,
                            %s, 'pending', '', 1, now(), now())
                    ON CONFLICT (id) DO UPDATE
                    SET status = 'pending',
                        decision_note = '',
                        start_date = EXCLUDED.start_date,
                        end_date = EXCLUDED.end_date,
                        updated_at = now()
                    """,
                    (
                        lrid,
                        E2E_ORG_A,
                        seed_eid,
                        emp_mem_map[mkey],
                        policy_ids["annual"],
                        d_s,
                        d_s,
                        reason_txt,
                    ),
                )
                await conn.execute(
                    """
                    INSERT INTO time_leave_ledger_entry (
                        id, org_id, employee_id, leave_type, entry_kind, delta_days,
                        source_type, source_id, note, created_at
                    )
                    VALUES (%s, %s, %s, 'annual', 'reservation', 1.00, 'leave_request', %s,
                            'Pending E2E hold', now())
                    ON CONFLICT (org_id, source_type, source_id, entry_kind) DO NOTHING
                    """,
                    (uuid.uuid4(), E2E_ORG_A, seed_eid, str(lrid)),
                )

            await conn.execute(
                """
                INSERT INTO time_attendance_day (
                    id, org_id, employee_id, work_date, shift_version_id, timezone,
                    worked_minutes, status, late_minutes, overtime_minutes, version, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, 'UTC', 480, 'present', 0, 0, 1, now())
                ON CONFLICT (org_id, employee_id, work_date) DO NOTHING
                """,
                (uuid.uuid4(), E2E_ORG_A, emp2_eid, today - timedelta(days=1), _shift_id),
            )
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT id FROM time_attendance_day WHERE org_id = %s AND employee_id = %s "
                    "AND work_date = %s",
                    (E2E_ORG_A, emp2_eid, today - timedelta(days=1)),
                )
                actual_day_id = (await cur.fetchone())[0]  # type: ignore[index]

            await conn.execute(
                """
                INSERT INTO time_attendance_correction (
                    id, org_id, employee_id, requester_membership_id, attendance_day_id,
                    work_date, reason, status, decision_note, version, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, 'Confidential clinic visit',
                        'pending_lead', '', 1, now(), now())
                ON CONFLICT (id) DO UPDATE
                SET status = 'pending_lead',
                    decision_note = '',
                    work_date = EXCLUDED.work_date,
                    attendance_day_id = EXCLUDED.attendance_day_id,
                    updated_at = now()
                """,
                (
                    uuid.UUID("51111111-0002-4111-8111-111111111111"),
                    E2E_ORG_A,
                    emp2_eid,
                    emp_mem_map["EMP-E2E-002"],
                    actual_day_id,
                    today - timedelta(days=1),
                ),
            )

            await conn.execute(
                """
                INSERT INTO collab_task (
                    id, org_id, creator_membership_id, assignee_membership_id, team_id,
                    title, description, priority, status, version, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, %s, 'Complete E2E Safety Signoff',
                        'Review quarterly checklist', 'high', 'open', 1, now(), now())
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    uuid.UUID("61111111-0002-4111-8111-111111111111"),
                    E2E_ORG_A,
                    emp_mem_map["EMP-E2E-005"],
                    emp_mem_map["EMP-E2E-002"],
                    E2E_TEAM_CORE,
                ),
            )

            ev_id = uuid.UUID("71111111-0002-4111-8111-111111111111")
            await conn.execute(
                """
                INSERT INTO collab_calendar_event (
                    id, org_id, creator_membership_id, team_id, title, event_kind, visibility,
                    starts_at, ends_at, timezone, location, description, status, version,
                    created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, 'E2E Core Sprint Planning', 'meeting', 'team',
                        now() + interval '1 day', now() + interval '1 day 1 hour', 'UTC',
                        'Room B', 'Team sync', 'scheduled', 1, now(), now())
                ON CONFLICT (id) DO NOTHING
                """,
                (ev_id, E2E_ORG_A, emp_mem_map["EMP-E2E-005"], E2E_TEAM_CORE),
            )
            await conn.execute(
                """
                INSERT INTO collab_event_participant (
                    id, org_id, event_id, membership_id, rsvp_status, updated_at
                )
                VALUES (%s, %s, %s, %s, 'invited', now())
                ON CONFLICT (org_id, event_id, membership_id) DO NOTHING
                """,
                (uuid.uuid4(), E2E_ORG_A, ev_id, emp_mem_map["EMP-E2E-002"]),
            )

            thr_id = uuid.UUID("81111111-0002-4111-8111-111111111111")
            await conn.execute(
                """
                INSERT INTO collab_inbox_thread (
                    id, org_id, creator_membership_id, subject, last_message_at, created_at
                )
                VALUES (%s, %s, %s, 'E2E Shift Coordination', now(), now())
                ON CONFLICT (id) DO NOTHING
                """,
                (thr_id, E2E_ORG_A, emp_mem_map["EMP-E2E-004"]),
            )
            await conn.execute(
                """
                INSERT INTO collab_inbox_message (
                    id, org_id, thread_id, sender_membership_id, body, created_at
                )
                VALUES (%s, %s, %s, %s, 'Please check the updated Core schedule.', now())
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    uuid.UUID("81111111-1111-4111-8111-111111111112"),
                    E2E_ORG_A,
                    thr_id,
                    emp_mem_map["EMP-E2E-004"],
                ),
            )
            for mk, r_at in [
                ("EMP-E2E-004", datetime.now(UTC)),
                ("EMP-E2E-002", None),
            ]:
                await conn.execute(
                    """
                    INSERT INTO collab_inbox_recipient (
                        id, org_id, thread_id, membership_id, read_at,
                        archived, starred, updated_at
                    )
                    VALUES (%s, %s, %s, %s, %s, false, false, now())
                    ON CONFLICT (org_id, thread_id, membership_id) DO NOTHING
                    """,
                    (uuid.uuid4(), E2E_ORG_A, thr_id, emp_mem_map[mk], r_at),
                )

            await conn.execute(
                """
                INSERT INTO collab_notification (
                    id, org_id, recipient_membership_id, category, title, summary,
                    action_href, logical_event_id, created_at
                )
                VALUES (%s, %s, %s, 'messages', 'Schedule Update',
                        'New thread in your inbox', '/inbox', 'e2e-seed-notif-1', now())
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    uuid.UUID("91111111-0002-4111-8111-111111111112"),
                    E2E_ORG_A,
                    emp_mem_map["EMP-E2E-002"],
                ),
            )
            await conn.execute(
                """
                DELETE FROM time_leave_ledger_entry
                WHERE org_id = %s
                  AND source_type = 'leave_request'
                  AND source_id IN (
                    SELECT id::text FROM time_leave_request
                    WHERE org_id = %s AND reason LIKE 'E2E Leave Note %%'
                  )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                "DELETE FROM time_leave_request "
                "WHERE org_id = %s AND reason LIKE 'E2E Leave Note %%'",
                (E2E_ORG_A,),
            )
            await conn.execute(
                """
                DELETE FROM time_attendance_correction
                WHERE org_id = %s
                  AND (reason LIKE 'Machine Error: E2E Transit Adjustment %%'
                       OR reason LIKE 'E2E Transit Adjustment %%')
                """,
                (E2E_ORG_A,),
            )
            await conn.execute(
                "DELETE FROM collab_task WHERE org_id = %s AND title LIKE 'E2E Followup %%'",
                (E2E_ORG_A,),
            )

            # Phase 4 Hiring fixtures (idempotent)
            job_open_id = uuid.UUID("41111111-0001-4111-8111-111111111111")
            job_design_id = uuid.UUID("41111111-0002-4111-8111-111111111111")
            cand_int_id = uuid.UUID("42222222-0001-4222-8222-222222222222")
            cand_hired_id = uuid.UUID("42222222-0002-4222-8222-222222222222")
            app_int_id = uuid.UUID("43333333-0001-4333-8333-333333333333")
            app_hired_id = uuid.UUID("43333333-0002-4333-8333-333333333333")
            interview_id = uuid.UUID("44444444-0001-4444-8444-444444444444")

            # Clean up any leftover E2E-created hiring records from prior runs
            await conn.execute(
                """
                DELETE FROM hiring_interview_participant
                WHERE org_id = %s AND interview_id IN (
                    SELECT id FROM hiring_interview
                    WHERE org_id = %s AND title LIKE 'E2E Interview %%'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                "DELETE FROM hiring_interview WHERE org_id = %s AND title LIKE 'E2E Interview %%'",
                (E2E_ORG_A,),
            )
            await conn.execute(
                """
                DELETE FROM hiring_stage_event
                WHERE org_id = %s AND application_id IN (
                    SELECT a.id FROM hiring_application a
                    JOIN hiring_candidate c ON c.org_id = a.org_id AND c.id = a.candidate_id
                    WHERE a.org_id = %s AND c.email LIKE 'e2e.cand.%%@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM hiring_application
                WHERE org_id = %s AND candidate_id IN (
                    SELECT id FROM hiring_candidate
                    WHERE org_id = %s AND email LIKE 'e2e.cand.%%@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM hiring_candidate
                WHERE org_id = %s AND email LIKE 'e2e.cand.%%@example.com'
                """,
                (E2E_ORG_A,),
            )
            await conn.execute(
                "DELETE FROM hiring_job_opening WHERE org_id = %s AND code LIKE 'REQ-E2E-TEST%%'",
                (E2E_ORG_A,),
            )
            # Clear prior converted drafts/employees for seed candidate Lukas Weber
            await conn.execute(
                """
                UPDATE hiring_application
                SET stage = 'hired',
                    onboarded_draft_id = NULL,
                    onboarded_employee_id = NULL,
                    version = 1,
                    updated_at = now()
                WHERE org_id = %s AND id = %s
                """,
                (E2E_ORG_A, app_hired_id),
            )
            await conn.execute(
                """
                DELETE FROM platform_idempotency_record
                WHERE org_id = %s AND idempotency_key LIKE 'conv-%%'
                """,
                (E2E_ORG_A,),
            )
            await conn.execute(
                """
                DELETE FROM people_onboarding_draft
                WHERE org_id = %s
                  AND (payload->>'source_application_id' = %s
                       OR payload->>'work_email' = 'lukas.weber.synth@example.com')
                """,
                (E2E_ORG_A, str(app_hired_id)),
            )
            await conn.execute(
                """
                DELETE FROM people_checklist_item
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM people_policy_acknowledgment
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM people_employment
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM tenancy_invite
                WHERE org_id = %s AND email = 'lukas.weber.synth@example.com'
                """,
                (E2E_ORG_A,),
            )
            await conn.execute(
                """
                DELETE FROM people_employee_contact
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM people_employee_sensitive_profile
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM time_leave_ledger_entry
                WHERE org_id = %s AND employee_id IN (
                    SELECT id FROM people_employee
                    WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM people_employee
                WHERE org_id = %s AND work_email = 'lukas.weber.synth@example.com'
                """,
                (E2E_ORG_A,),
            )

            for jid, jcode, jtitle, jdept, jdept_name, jteam in [
                (
                    job_open_id,
                    "REQ-E2E-001",
                    "Platform Backend Engineer",
                    E2E_DEPT_ENG,
                    "Engineering",
                    E2E_TEAM_CORE,
                ),
                (
                    job_design_id,
                    "REQ-E2E-002",
                    "Lead Product Designer",
                    E2E_DEPT_ENG,
                    "Engineering",
                    E2E_TEAM_CORE,
                ),
            ]:
                await conn.execute(
                    """
                    INSERT INTO hiring_job_opening (
                        id, org_id, code, title, department_id, department_name, team_id,
                        work_model, employment_type, location, headcount, salary_min, salary_max,
                        currency, status, description, created_by_membership_id,
                        opened_at, closed_at, version, created_at, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, %s,
                        'hybrid', 'full_time', 'Austin, TX', 2, 120000, 155000,
                        'USD', 'open', 'Seeded synthetic requisition for E2E recruitment flow.',
                        %s, now(), NULL, 1, now(), now()
                    )
                    ON CONFLICT (id) DO UPDATE
                    SET title = EXCLUDED.title, status = 'open', headcount = 2
                    """,
                    (
                        jid,
                        E2E_ORG_A,
                        jcode,
                        jtitle,
                        jdept,
                        jdept_name,
                        jteam,
                        emp_mem_map["EMP-E2E-004"],
                    ),
                )

            for cid, cname, cemail, cphone, cloc, csrc in [
                (
                    cand_int_id,
                    "Amina Patel",
                    "amina.patel.synth@example.com",
                    "+1-555-0141",
                    "Austin, TX",
                    "Referral",
                ),
                (
                    cand_hired_id,
                    "Lukas Weber",
                    "lukas.weber.synth@example.com",
                    "+1-555-0142",
                    "Remote",
                    "LinkedIn",
                ),
            ]:
                await conn.execute(
                    """
                    INSERT INTO hiring_candidate (
                        id, org_id, full_name, email, phone, location, source,
                        resume_file_id, notes, version, created_at, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s, %s, NULL,
                        'Synthetic candidate record', 1, now(), now()
                    )
                    ON CONFLICT (id) DO UPDATE
                    SET full_name = EXCLUDED.full_name, email = EXCLUDED.email
                    """,
                    (cid, E2E_ORG_A, cname, cemail, cphone, cloc, csrc),
                )

            for aid, ajid, acid, astg, asal, atitle in [
                (
                    app_int_id,
                    job_open_id,
                    cand_int_id,
                    "interview",
                    138000,
                    "Platform Backend Engineer",
                ),
                (
                    app_hired_id,
                    job_design_id,
                    cand_hired_id,
                    "hired",
                    142000,
                    "Lead Product Designer",
                ),
            ]:
                await conn.execute(
                    """
                    INSERT INTO hiring_application (
                        id, org_id, job_opening_id, candidate_id, stage, offered_salary,
                        offered_currency, offer_job_title, offer_department_id, offer_team_id,
                        offer_work_model, offer_employment_type, onboarded_draft_id,
                        onboarded_employee_id, applied_at, version, created_at, updated_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s, %s,
                        'USD', %s, %s, %s,
                        'hybrid', 'full_time', NULL, NULL, now(), 1, now(), now()
                    )
                    ON CONFLICT (id) DO UPDATE
                    SET stage = EXCLUDED.stage,
                        offered_salary = EXCLUDED.offered_salary,
                        offer_job_title = EXCLUDED.offer_job_title,
                        onboarded_draft_id = NULL,
                        onboarded_employee_id = NULL
                    """,
                    (aid, E2E_ORG_A, ajid, acid, astg, asal, atitle, E2E_DEPT_ENG, E2E_TEAM_CORE),
                )

            await conn.execute(
                """
                INSERT INTO hiring_stage_event (
                    id, org_id, application_id, from_stage, to_stage,
                    actor_membership_id, reason, created_at
                )
                VALUES
                    (%s, %s, %s, '', 'applied', %s, 'Initial application received', now()),
                    (
                        %s, %s, %s, 'applied', 'interview', %s,
                        'Shortlisted for technical loop', now()
                    ),
                    (%s, %s, %s, 'offer', 'hired', %s, 'Offer accepted by candidate', now())
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    uuid.UUID("43444444-0001-4344-8344-434444444444"),
                    E2E_ORG_A,
                    app_int_id,
                    emp_mem_map["EMP-E2E-004"],
                    uuid.UUID("43444444-0002-4344-8344-434444444444"),
                    E2E_ORG_A,
                    app_int_id,
                    emp_mem_map["EMP-E2E-004"],
                    uuid.UUID("43444444-0003-4344-8344-434444444444"),
                    E2E_ORG_A,
                    app_hired_id,
                    emp_mem_map["EMP-E2E-004"],
                ),
            )

            await conn.execute(
                """
                INSERT INTO hiring_interview (
                    id, org_id, application_id, title, interview_kind, starts_at, ends_at,
                    timezone, location, meeting_link, status, notes, created_by_membership_id,
                    version, created_at, updated_at
                )
                VALUES (
                    %s, %s, %s, 'Technical Architecture Panel', 'technical',
                    now() + interval '2 days', now() + interval '2 days 1 hour',
                    'UTC', 'Room 4B / Meet', 'https://meet.example.com/e2e-arch',
                    'scheduled', 'Focus on distributed SQL and async systems',
                    %s, 1, now(), now()
                )
                ON CONFLICT (id) DO UPDATE SET status = 'scheduled'
                """,
                (interview_id, E2E_ORG_A, app_int_id, emp_mem_map["EMP-E2E-004"]),
            )
            await conn.execute(
                """
                INSERT INTO hiring_interview_participant (
                    id, org_id, interview_id, membership_id, role, response_status,
                    feedback, rating, created_at, updated_at
                )
                VALUES (%s, %s, %s, %s, 'interviewer', 'accepted', '', NULL, now(), now())
                ON CONFLICT (org_id, interview_id, membership_id) DO NOTHING
                """,
                (
                    uuid.UUID("44555555-0001-4455-8455-445555555555"),
                    E2E_ORG_A,
                    interview_id,
                    emp_mem_map["EMP-E2E-005"],
                ),
            )

            # Phase 4 Performance Review fixtures (idempotent)
            cyc_active_id = uuid.UUID("51111111-0001-4111-8111-111111111111")
            cyc_hist_id = uuid.UUID("51111111-0002-4111-8111-111111111111")
            rec_active_emp_id = uuid.UUID("52222222-0001-4222-8222-222222222222")
            rec_active_fin_id = uuid.UUID("52222222-0002-4222-8222-222222222222")
            rec_hist_emp_id = uuid.UUID("52222222-0003-4222-8222-222222222222")
            assign_lead_emp_id = uuid.UUID("53333333-0001-4333-8333-333333333333")
            ans_hist_emp_id = uuid.UUID("54444444-0001-4444-8444-444444444444")
            assign_hist_emp_id = uuid.UUID("53333333-0002-4333-8333-333333333333")

            await conn.execute(
                """
                DELETE FROM reviews_answer
                WHERE org_id = %s AND review_id IN (
                    SELECT r.id FROM reviews_record r
                    JOIN reviews_cycle c ON c.org_id = r.org_id AND c.id = r.cycle_id
                    WHERE r.org_id = %s AND c.name LIKE 'E2E Cycle %%'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM reviews_assignment
                WHERE org_id = %s AND cycle_id IN (
                    SELECT id FROM reviews_cycle WHERE org_id = %s AND name LIKE 'E2E Cycle %%'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                """
                DELETE FROM reviews_record
                WHERE org_id = %s AND cycle_id IN (
                    SELECT id FROM reviews_cycle WHERE org_id = %s AND name LIKE 'E2E Cycle %%'
                )
                """,
                (E2E_ORG_A, E2E_ORG_A),
            )
            await conn.execute(
                "DELETE FROM reviews_cycle WHERE org_id = %s AND name LIKE 'E2E Cycle %%'",
                (E2E_ORG_A,),
            )
            # Clean any answer submitted on active review during prior E2E runs
            await conn.execute(
                "DELETE FROM reviews_answer WHERE org_id = %s AND review_id = %s",
                (E2E_ORG_A, rec_active_emp_id),
            )

            await conn.execute(
                """
                INSERT INTO reviews_cycle (
                    id, org_id, name, period_kind, period_label, starts_on, ends_on,
                    status, created_by_membership_id, version, created_at, updated_at
                )
                VALUES
                    (%s, %s, 'Q3 2026 Active Appraisal', 'quarterly', 'Q3 2026',
                     '2026-07-01', '2026-09-30', 'active', %s, 1, now(), now()),
                    (%s, %s, 'Q2 2026 Completed Cycle', 'quarterly', 'Q2 2026',
                     '2026-04-01', '2026-06-30', 'closed', %s, 1, now(), now())
                ON CONFLICT (id) DO UPDATE
                SET name = EXCLUDED.name, status = EXCLUDED.status
                """,
                (
                    cyc_active_id,
                    E2E_ORG_A,
                    emp_mem_map["EMP-E2E-004"],
                    cyc_hist_id,
                    E2E_ORG_A,
                    emp_mem_map["EMP-E2E-004"],
                ),
            )

            # Active drafts for Employee Synth & Treasury Coworker + Q2 published record
            await conn.execute(
                """
                INSERT INTO reviews_record (
                    id, org_id, cycle_id, employee_id, status, overall_score, rating_label,
                    teamwork_score, quality_score, problem_solving_score, time_management_score,
                    public_summary, private_calibration_note, published_at,
                    published_by_membership_id, version, created_at, updated_at
                )
                VALUES
                    (%s, %s, %s, %s, 'draft', NULL, '', NULL, NULL, NULL, NULL,
                     '', '', NULL, NULL, 1, now(), now()),
                    (%s, %s, %s, %s, 'draft', 76.00, 'Approaching Goals',
                     3.80, 3.90, 3.70, 3.80,
                     'Internal calibration in progress.',
                     'HR private note: monitor workload balance.',
                     NULL, NULL, 1, now(), now()),
                    (%s, %s, %s, %s, 'published', 91.50, 'Exceeds Expectations',
                     4.70, 4.60, 4.50, 4.50,
                     'Consistently delivered polished product design specs ahead of schedule.',
                     'HR private calibration note: ready for senior design track.',
                     now(), %s, 1, now(), now())
                ON CONFLICT (id) DO UPDATE
                SET status = EXCLUDED.status,
                    overall_score = EXCLUDED.overall_score,
                    rating_label = EXCLUDED.rating_label,
                    teamwork_score = EXCLUDED.teamwork_score,
                    quality_score = EXCLUDED.quality_score,
                    problem_solving_score = EXCLUDED.problem_solving_score,
                    time_management_score = EXCLUDED.time_management_score,
                    public_summary = EXCLUDED.public_summary,
                    private_calibration_note = EXCLUDED.private_calibration_note
                """,
                (
                    rec_active_emp_id,
                    E2E_ORG_A,
                    cyc_active_id,
                    uuid.UUID("11111111-0002-4111-8111-111111111111"),
                    rec_active_fin_id,
                    E2E_ORG_A,
                    cyc_active_id,
                    uuid.UUID("11111111-0007-4111-8111-111111111111"),
                    rec_hist_emp_id,
                    E2E_ORG_A,
                    cyc_hist_id,
                    uuid.UUID("11111111-0002-4111-8111-111111111111"),
                    emp_mem_map["EMP-E2E-004"],
                ),
            )

            await conn.execute(
                """
                INSERT INTO reviews_assignment (
                    id, org_id, cycle_id, subject_employee_id, reviewer_membership_id,
                    reviewer_stage, status, due_on, assigned_by_membership_id,
                    version, created_at, updated_at
                )
                VALUES
                    (%s, %s, %s, %s, %s, 'lead', 'assigned', '2026-09-20', %s, 1, now(), now()),
                    (%s, %s, %s, %s, %s, 'lead', 'submitted', '2026-06-20', %s, 1, now(), now())
                ON CONFLICT (id) DO UPDATE
                SET status = EXCLUDED.status
                """,
                (
                    assign_lead_emp_id,
                    E2E_ORG_A,
                    cyc_active_id,
                    uuid.UUID("11111111-0002-4111-8111-111111111111"),
                    emp_mem_map["EMP-E2E-005"],
                    emp_mem_map["EMP-E2E-004"],
                    assign_hist_emp_id,
                    E2E_ORG_A,
                    cyc_hist_id,
                    uuid.UUID("11111111-0002-4111-8111-111111111111"),
                    emp_mem_map["EMP-E2E-005"],
                    emp_mem_map["EMP-E2E-004"],
                ),
            )

            await conn.execute(
                """
                INSERT INTO reviews_answer (
                    id, org_id, review_id, assignment_id, reviewer_stage, author_membership_id,
                    scores_json, private_comment, shared_comment, is_draft, submitted_at,
                    version, created_at, updated_at
                )
                VALUES (
                    %s, %s, %s, %s, 'lead', %s,
                    (
                        '{"teamwork": 4.7, "quality": 4.6, '
                        '"problem_solving": 4.5, "time_management": 4.5}'
                    )::jsonb,
                    'Private lead calibration note.',
                    'Great cross-team collaboration throughout Q2.',
                    false, now(), 1, now(), now()
                )
                ON CONFLICT (id) DO NOTHING
                """,
                (
                    ans_hist_emp_id,
                    E2E_ORG_A,
                    rec_hist_emp_id,
                    assign_hist_emp_id,
                    emp_mem_map["EMP-E2E-005"],
                ),
            )

            await bump_hiring_epoch(conn, E2E_ORG_A)
            await bump_reviews_epoch(conn, E2E_ORG_A)
            await bump_time_epoch(conn, E2E_ORG_A)
            await bump_collab_epoch(conn, E2E_ORG_A)
            await conn.execute(
                "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE 'auth:%%'"
            )

            # Org Beta isolated fixtures
            await set_tenant_context(conn, org_id=E2E_ORG_B)
            m_adm_b = uuid.UUID("a2222222-2222-4222-8222-222222222222")
            for mid, uid, is_adm, rslug in [
                (m_adm_b, E2E_ADMIN_USER, True, "system_admin"),
                (
                    uuid.UUID("82222222-2222-4222-8222-222222222222"),
                    E2E_BETA_USER,
                    False,
                    "hr_manager",
                ),
            ]:
                await conn.execute(
                    """
                    INSERT INTO tenancy_membership (
                        id, org_id, user_id, status, is_org_admin, version, created_at, updated_at
                    )
                    VALUES (%s, %s, %s, 'active', %s, 1, now(), now())
                    ON CONFLICT (org_id, user_id) DO UPDATE
                    SET status = 'active', is_org_admin = EXCLUDED.is_org_admin
                    """,
                    (mid, E2E_ORG_B, uid, is_adm),
                )
                async with conn.cursor() as cur:
                    await cur.execute(
                        "SELECT id FROM tenancy_membership WHERE org_id = %s AND user_id = %s",
                        (E2E_ORG_B, uid),
                    )
                    actual_mid_b = (await cur.fetchone())[0]  # type: ignore[index]
                    await cur.execute(
                        "SELECT 1 FROM tenancy_role_grant "
                        "WHERE org_id = %s AND membership_id = %s AND role_version_id = %s "
                        "AND revoked_at IS NULL",
                        (E2E_ORG_B, actual_mid_b, vers_b[rslug]),
                    )
                    if await cur.fetchone() is None:
                        await conn.execute(
                            """
                            INSERT INTO tenancy_role_grant (
                                id, org_id, membership_id, role_version_id,
                                effective_from, created_at
                            )
                            VALUES (%s, %s, %s, %s, %s, now())
                            """,
                            (uuid.uuid4(), E2E_ORG_B, actual_mid_b, vers_b[rslug], today),
                        )

            beta_emp_id = uuid.UUID("22222222-0001-4222-8222-222222222222")
            await conn.execute(
                """
                INSERT INTO people_employee (
                    id, org_id, membership_id, employee_number, full_name, preferred_name,
                    work_email, job_title, work_model, employment_type, status, hire_date,
                    location, version, created_at, updated_at
                )
                VALUES (
                    %s, %s, NULL, 'EMP-BETA-1', 'Beta Secret Employee', '',
                    'beta.e2e@example.com', 'Beta Ops', 'remote', 'full_time', 'active',
                    '2026-01-20', 'Boston', 1, now(), now()
                )
                ON CONFLICT (org_id, employee_number) DO NOTHING
                """,
                (beta_emp_id, E2E_ORG_B),
            )
            await bump_people_epoch(conn, E2E_ORG_B)

    await close_loop_pools()
    print(
        json.dumps(
            {
                "orgA": str(E2E_ORG_A),
                "orgB": str(E2E_ORG_B),
                "adminEmail": "admin.e2e@example.com",
                "employeeEmail": "emp.e2e@example.com",
                "financeEmail": "fin.e2e@example.com",
                "hrEmail": "hr.e2e@example.com",
                "leadEmail": "lead.e2e@example.com",
                "seniorEmail": "senior.e2e@example.com",
                "empEmployeeId": "11111111-0002-4111-8111-111111111111",
                "empOtherEmployeeId": "11111111-0007-4111-8111-111111111111",
                "betaEmployeeId": "22222222-0001-4222-8222-222222222222",
                "password": E2E_PASSWORD,
                "totpSecret": totp_secret,
                "totpCode": compute_totp(totp_secret),
            }
        )
    )


if __name__ == "__main__":
    asyncio.run(main())
