"""Composite tenant FKs, uniqueness, self-review trigger, and forced RLS for reviews."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("reviews", "0001_initial"),
        ("people", "0002_people_constraints_rls"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE reviews_cycle
                ADD CONSTRAINT reviews_cycle_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT reviews_cycle_org_name_uq UNIQUE (org_id, name),
                ADD CONSTRAINT reviews_cycle_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT reviews_cycle_kind_chk
                    CHECK (period_kind IN ('monthly', 'quarterly', 'annual')),
                ADD CONSTRAINT reviews_cycle_status_chk
                    CHECK (status IN ('draft', 'active', 'closed')),
                ADD CONSTRAINT reviews_cycle_dates_chk
                    CHECK (ends_on >= starts_on);

            ALTER TABLE reviews_assignment
                ADD CONSTRAINT reviews_assign_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT reviews_assign_unique_uq
                    UNIQUE (org_id, cycle_id, subject_employee_id, reviewer_membership_id, reviewer_stage),
                ADD CONSTRAINT reviews_assign_cycle_fk
                    FOREIGN KEY (org_id, cycle_id)
                    REFERENCES reviews_cycle (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_assign_emp_fk
                    FOREIGN KEY (org_id, subject_employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_assign_rev_fk
                    FOREIGN KEY (org_id, reviewer_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_assign_by_fk
                    FOREIGN KEY (org_id, assigned_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT reviews_assign_stage_chk
                    CHECK (reviewer_stage IN ('lead', 'manager', 'hr', 'peer')),
                ADD CONSTRAINT reviews_assign_status_chk
                    CHECK (status IN ('assigned', 'submitted', 'revoked'));

            CREATE OR REPLACE FUNCTION reviews_guard_no_self_review()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            DECLARE
                subj_mem uuid;
            BEGIN
                SELECT membership_id INTO subj_mem
                FROM people_employee
                WHERE org_id = NEW.org_id AND id = NEW.subject_employee_id;

                IF subj_mem IS NOT NULL AND subj_mem = NEW.reviewer_membership_id THEN
                    RAISE EXCEPTION 'Self-review assignment forbidden for employee %', NEW.subject_employee_id
                        USING ERRCODE = 'check_violation';
                END IF;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER reviews_no_self_review_trg
                BEFORE INSERT OR UPDATE ON reviews_assignment
                FOR EACH ROW
                EXECUTE FUNCTION reviews_guard_no_self_review();

            ALTER TABLE reviews_record
                ADD CONSTRAINT reviews_rec_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT reviews_rec_cycle_emp_uq UNIQUE (org_id, cycle_id, employee_id),
                ADD CONSTRAINT reviews_rec_cycle_fk
                    FOREIGN KEY (org_id, cycle_id)
                    REFERENCES reviews_cycle (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_rec_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_rec_pub_fk
                    FOREIGN KEY (org_id, published_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT reviews_rec_status_chk
                    CHECK (status IN ('draft', 'submitted', 'published')),
                ADD CONSTRAINT reviews_rec_score_chk
                    CHECK (
                        overall_score IS NULL
                        OR (overall_score >= 0 AND overall_score <= 100)
                    );

            CREATE INDEX reviews_rec_org_status_idx
                ON reviews_record (org_id, status, updated_at DESC);

            ALTER TABLE reviews_answer
                ADD CONSTRAINT reviews_ans_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT reviews_ans_rec_assign_uq
                    UNIQUE (org_id, review_id, assignment_id),
                ADD CONSTRAINT reviews_ans_rec_fk
                    FOREIGN KEY (org_id, review_id)
                    REFERENCES reviews_record (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_ans_assign_fk
                    FOREIGN KEY (org_id, assignment_id)
                    REFERENCES reviews_assignment (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT reviews_ans_author_fk
                    FOREIGN KEY (org_id, author_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT reviews_ans_stage_chk
                    CHECK (reviewer_stage IN ('lead', 'manager', 'hr', 'peer'));

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'reviews_cycle',
                    'reviews_assignment',
                    'reviews_record',
                    'reviews_answer'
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
                    'reviews_answer',
                    'reviews_record',
                    'reviews_assignment',
                    'reviews_cycle'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;
            DROP TRIGGER IF EXISTS reviews_no_self_review_trg ON reviews_assignment;
            DROP FUNCTION IF EXISTS reviews_guard_no_self_review();
            """,
        ),
    ]
