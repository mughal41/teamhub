"""Composite tenant FKs, uniqueness, checks, and forced RLS for hiring."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("hiring", "0001_initial"),
        ("people", "0002_people_constraints_rls"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE hiring_job_opening
                ADD CONSTRAINT hiring_job_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT hiring_job_org_code_uq UNIQUE (org_id, code),
                ADD CONSTRAINT hiring_job_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT hiring_job_work_model_chk
                    CHECK (work_model IN ('onsite', 'hybrid', 'remote')),
                ADD CONSTRAINT hiring_job_emp_type_chk
                    CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern')),
                ADD CONSTRAINT hiring_job_status_chk
                    CHECK (status IN ('draft', 'open', 'paused', 'closed')),
                ADD CONSTRAINT hiring_job_headcount_chk
                    CHECK (headcount >= 1),
                ADD CONSTRAINT hiring_job_salary_chk
                    CHECK (
                        salary_min IS NULL
                        OR salary_max IS NULL
                        OR salary_max >= salary_min
                    );

            CREATE INDEX hiring_job_org_status_idx
                ON hiring_job_opening (org_id, status, created_at DESC);

            ALTER TABLE hiring_candidate
                ADD CONSTRAINT hiring_cand_org_id_uq UNIQUE (org_id, id);

            CREATE UNIQUE INDEX hiring_cand_org_email_uq
                ON hiring_candidate (org_id, lower(email));

            ALTER TABLE hiring_application
                ADD CONSTRAINT hiring_app_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT hiring_app_job_cand_uq
                    UNIQUE (org_id, job_opening_id, candidate_id),
                ADD CONSTRAINT hiring_app_job_fk
                    FOREIGN KEY (org_id, job_opening_id)
                    REFERENCES hiring_job_opening (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_app_cand_fk
                    FOREIGN KEY (org_id, candidate_id)
                    REFERENCES hiring_candidate (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_app_draft_fk
                    FOREIGN KEY (org_id, onboarded_draft_id)
                    REFERENCES people_onboarding_draft (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT hiring_app_stage_chk
                    CHECK (
                        stage IN (
                            'applied',
                            'screening',
                            'interview',
                            'offer',
                            'hired',
                            'rejected',
                            'withdrawn'
                        )
                    ),
                ADD CONSTRAINT hiring_app_offer_wm_chk
                    CHECK (offer_work_model IN ('onsite', 'hybrid', 'remote')),
                ADD CONSTRAINT hiring_app_offer_et_chk
                    CHECK (
                        offer_employment_type IN ('full_time', 'part_time', 'contract', 'intern')
                    );

            CREATE UNIQUE INDEX hiring_app_org_draft_uq
                ON hiring_application (org_id, onboarded_draft_id)
                WHERE onboarded_draft_id IS NOT NULL;

            CREATE INDEX hiring_app_org_stage_idx
                ON hiring_application (org_id, stage, applied_at DESC);

            ALTER TABLE hiring_stage_event
                ADD CONSTRAINT hiring_stage_ev_app_fk
                    FOREIGN KEY (org_id, application_id)
                    REFERENCES hiring_application (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_stage_ev_actor_fk
                    FOREIGN KEY (org_id, actor_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT;

            CREATE INDEX hiring_stage_ev_app_idx
                ON hiring_stage_event (org_id, application_id, created_at ASC);

            ALTER TABLE hiring_interview
                ADD CONSTRAINT hiring_int_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT hiring_int_app_fk
                    FOREIGN KEY (org_id, application_id)
                    REFERENCES hiring_application (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_int_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT hiring_int_kind_chk
                    CHECK (interview_kind IN ('screen', 'technical', 'panel', 'final')),
                ADD CONSTRAINT hiring_int_status_chk
                    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
                ADD CONSTRAINT hiring_int_times_chk
                    CHECK (ends_at > starts_at);

            CREATE INDEX hiring_int_org_starts_idx
                ON hiring_interview (org_id, starts_at ASC);

            ALTER TABLE hiring_interview_participant
                ADD CONSTRAINT hiring_int_part_uq
                    UNIQUE (org_id, interview_id, membership_id),
                ADD CONSTRAINT hiring_int_part_int_fk
                    FOREIGN KEY (org_id, interview_id)
                    REFERENCES hiring_interview (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_int_part_mem_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT hiring_int_part_role_chk
                    CHECK (role IN ('interviewer', 'lead_interviewer', 'observer')),
                ADD CONSTRAINT hiring_int_part_resp_chk
                    CHECK (response_status IN ('pending', 'accepted', 'declined')),
                ADD CONSTRAINT hiring_int_part_rating_chk
                    CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5));

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'hiring_job_opening',
                    'hiring_candidate',
                    'hiring_application',
                    'hiring_stage_event',
                    'hiring_interview',
                    'hiring_interview_participant'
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
                    'hiring_interview_participant',
                    'hiring_interview',
                    'hiring_stage_event',
                    'hiring_application',
                    'hiring_candidate',
                    'hiring_job_opening'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;
            """,
        ),
    ]
