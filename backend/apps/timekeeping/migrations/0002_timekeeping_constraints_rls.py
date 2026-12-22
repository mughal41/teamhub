"""Composite tenant FKs, uniqueness, overlap triggers, and forced RLS for timekeeping."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("timekeeping", "0001_initial"),
        ("people", "0002_people_constraints_rls"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE time_shift_version
                ADD CONSTRAINT time_shift_ver_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT time_shift_ver_code_uq UNIQUE (org_id, code, version_number),
                ADD CONSTRAINT time_shift_pattern_chk
                    CHECK (punch_pattern IN ('two_punch', 'four_punch')),
                ADD CONSTRAINT time_shift_status_chk
                    CHECK (status IN ('active', 'archived'));

            ALTER TABLE time_shift_assignment
                ADD CONSTRAINT time_shift_assign_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_shift_assign_ver_fk
                    FOREIGN KEY (org_id, shift_version_id)
                    REFERENCES time_shift_version (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT time_shift_assign_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from);

            CREATE OR REPLACE FUNCTION time_guard_shift_assign_overlap()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF EXISTS (
                    SELECT 1
                    FROM time_shift_assignment existing
                    WHERE existing.org_id = NEW.org_id
                      AND existing.employee_id = NEW.employee_id
                      AND existing.id <> NEW.id
                      AND daterange(
                            existing.effective_from,
                            COALESCE(existing.effective_to, '9999-12-31'::date),
                            '[]'
                          ) && daterange(
                            NEW.effective_from,
                            COALESCE(NEW.effective_to, '9999-12-31'::date),
                            '[]'
                          )
                ) THEN
                    RAISE EXCEPTION 'Overlapping shift assignment for employee %', NEW.employee_id
                        USING ERRCODE = 'exclusion_violation';
                END IF;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER time_shift_assign_overlap_trg
                BEFORE INSERT OR UPDATE ON time_shift_assignment
                FOR EACH ROW
                EXECUTE FUNCTION time_guard_shift_assign_overlap();

            ALTER TABLE time_holiday_calendar
                ADD CONSTRAINT time_holiday_org_date_loc_uq
                    UNIQUE (org_id, holiday_date, location_code),
                ADD CONSTRAINT time_holiday_kind_chk
                    CHECK (holiday_kind IN ('public', 'company', 'optional'));

            ALTER TABLE time_attendance_day
                ADD CONSTRAINT time_att_day_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT time_att_day_emp_date_uq UNIQUE (org_id, employee_id, work_date),
                ADD CONSTRAINT time_att_day_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_att_day_shift_fk
                    FOREIGN KEY (org_id, shift_version_id)
                    REFERENCES time_shift_version (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT time_att_day_status_chk
                    CHECK (status IN ('present', 'late', 'absent', 'leave', 'holiday', 'half_day'));

            CREATE INDEX time_att_day_org_date_idx
                ON time_attendance_day (org_id, work_date DESC, employee_id);

            ALTER TABLE time_punch_event
                ADD CONSTRAINT time_punch_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_punch_shift_fk
                    FOREIGN KEY (org_id, shift_version_id)
                    REFERENCES time_shift_version (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT time_punch_day_fk
                    FOREIGN KEY (org_id, attendance_day_id)
                    REFERENCES time_attendance_day (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_punch_kind_chk
                    CHECK (kind IN ('check_in', 'break_start', 'break_end', 'check_out')),
                ADD CONSTRAINT time_punch_source_chk
                    CHECK (source IN ('web', 'mobile', 'correction', 'manual_hr'));

            CREATE INDEX time_punch_emp_rec_idx
                ON time_punch_event (org_id, employee_id, recorded_at DESC);

            ALTER TABLE time_attendance_correction
                ADD CONSTRAINT time_corr_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_corr_day_fk
                    FOREIGN KEY (org_id, attendance_day_id)
                    REFERENCES time_attendance_day (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_corr_req_fk
                    FOREIGN KEY (org_id, requester_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT time_corr_status_chk
                    CHECK (
                        status IN ('pending_lead', 'pending_hr', 'approved', 'rejected', 'withdrawn')
                    );

            ALTER TABLE time_leave_policy_version
                ADD CONSTRAINT time_leave_pol_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT time_leave_pol_type_ver_uq
                    UNIQUE (org_id, leave_type, version_number),
                ADD CONSTRAINT time_leave_pol_status_chk
                    CHECK (status IN ('active', 'archived'));

            ALTER TABLE time_leave_request
                ADD CONSTRAINT time_leave_req_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT time_leave_req_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_leave_req_pol_fk
                    FOREIGN KEY (org_id, leave_policy_version_id)
                    REFERENCES time_leave_policy_version (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT time_leave_req_dates_chk CHECK (end_date >= start_date),
                ADD CONSTRAINT time_leave_req_days_chk CHECK (requested_days > 0),
                ADD CONSTRAINT time_leave_req_portion_chk
                    CHECK (portion IN ('full_day', 'half_day_am', 'half_day_pm')),
                ADD CONSTRAINT time_leave_req_status_chk
                    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'));

            CREATE INDEX time_leave_req_org_status_idx
                ON time_leave_request (org_id, status, start_date DESC);

            ALTER TABLE time_leave_ledger_entry
                ADD CONSTRAINT time_leave_ledger_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT time_leave_ledger_source_uq
                    UNIQUE (org_id, source_type, source_id, entry_kind),
                ADD CONSTRAINT time_leave_ledger_kind_chk
                    CHECK (entry_kind IN ('accrual', 'reservation', 'release', 'deduction', 'reversal'));

            CREATE INDEX time_leave_ledger_emp_type_idx
                ON time_leave_ledger_entry (org_id, employee_id, leave_type);

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'time_shift_version',
                    'time_shift_assignment',
                    'time_holiday_calendar',
                    'time_punch_event',
                    'time_attendance_day',
                    'time_attendance_correction',
                    'time_leave_policy_version',
                    'time_leave_request',
                    'time_leave_ledger_entry'
                ]
                LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format(
                        'CREATE POLICY tenant_isolation_policy ON %I '
                        'USING (org_id = app_current_org_id()) '
                        'WITH CHECK (org_id = app_current_org_id())',
                        tbl
                    );
                END LOOP;
            END
            $$;
            """,
            reverse_sql="""
            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'time_leave_ledger_entry',
                    'time_leave_request',
                    'time_leave_policy_version',
                    'time_attendance_correction',
                    'time_punch_event',
                    'time_attendance_day',
                    'time_holiday_calendar',
                    'time_shift_assignment',
                    'time_shift_version'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;
            DROP TRIGGER IF EXISTS time_shift_assign_overlap_trg ON time_shift_assignment;
            DROP FUNCTION IF EXISTS time_guard_shift_assign_overlap();
            """,
        ),
    ]
