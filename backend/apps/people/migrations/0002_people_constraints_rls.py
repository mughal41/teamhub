"""Composite tenant FKs, uniqueness, effective-date overlap guard, and forced RLS for people."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("people", "0001_initial"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE people_employee
                ADD CONSTRAINT people_employee_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_employee_org_num_uq UNIQUE (org_id, employee_number),
                ADD CONSTRAINT people_employee_membership_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employee_department_fk
                    FOREIGN KEY (org_id, department_id)
                    REFERENCES tenancy_department (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employee_team_fk
                    FOREIGN KEY (org_id, primary_team_id)
                    REFERENCES tenancy_team (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employee_work_model_chk
                    CHECK (work_model IN ('remote', 'hybrid', 'onsite')),
                ADD CONSTRAINT people_employee_emp_type_chk
                    CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern')),
                ADD CONSTRAINT people_employee_status_chk
                    CHECK (status IN ('active', 'onboarding', 'leave', 'inactive', 'terminated')),
                ADD CONSTRAINT people_employee_term_date_chk
                    CHECK (termination_date IS NULL OR termination_date >= hire_date);

            CREATE UNIQUE INDEX people_employee_org_email_uq
                ON people_employee (org_id, LOWER(work_email));

            CREATE UNIQUE INDEX people_employee_org_membership_uq
                ON people_employee (org_id, membership_id)
                WHERE membership_id IS NOT NULL;

            CREATE INDEX people_employee_org_status_id_idx
                ON people_employee (org_id, status, id);

            CREATE INDEX people_employee_org_dept_id_idx
                ON people_employee (org_id, department_id, id);

            CREATE INDEX people_employee_org_team_id_idx
                ON people_employee (org_id, primary_team_id, id);

            ALTER TABLE people_employment
                ADD CONSTRAINT people_employment_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_employment_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_employment_dept_fk
                    FOREIGN KEY (org_id, department_id)
                    REFERENCES tenancy_department (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employment_team_fk
                    FOREIGN KEY (org_id, team_id)
                    REFERENCES tenancy_team (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employment_manager_fk
                    FOREIGN KEY (org_id, manager_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_employment_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from),
                ADD CONSTRAINT people_employment_type_chk
                    CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern'));

            CREATE INDEX people_employment_emp_dates_idx
                ON people_employment (org_id, employee_id, effective_from DESC);

            CREATE OR REPLACE FUNCTION people_guard_employment_overlap()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF EXISTS (
                    SELECT 1
                    FROM people_employment existing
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
                    RAISE EXCEPTION 'Overlapping employment interval for employee %', NEW.employee_id
                        USING ERRCODE = 'exclusion_violation';
                END IF;
                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER people_employment_overlap_trg
                BEFORE INSERT OR UPDATE ON people_employment
                FOR EACH ROW
                EXECUTE FUNCTION people_guard_employment_overlap();

            ALTER TABLE people_employee_contact
                ADD CONSTRAINT people_contact_org_emp_uq UNIQUE (org_id, employee_id),
                ADD CONSTRAINT people_contact_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE people_employee_sensitive_profile
                ADD CONSTRAINT people_sensitive_org_emp_uq UNIQUE (org_id, employee_id),
                ADD CONSTRAINT people_sensitive_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE people_policy_acknowledgment
                ADD CONSTRAINT people_policy_ack_uq
                    UNIQUE (org_id, employee_id, policy_code, policy_version),
                ADD CONSTRAINT people_policy_ack_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_policy_ack_member_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE people_file_object
                ADD CONSTRAINT people_file_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_file_owner_fk
                    FOREIGN KEY (org_id, owner_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_file_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_file_status_chk
                    CHECK (
                        status IN (
                            'pending_upload',
                            'quarantined',
                            'clean',
                            'infected',
                            'deleted'
                        )
                    ),
                ADD CONSTRAINT people_file_size_chk
                    CHECK (size_bytes >= 0 AND size_bytes <= 26214400);

            ALTER TABLE people_document
                ADD CONSTRAINT people_document_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_document_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_document_file_fk
                    FOREIGN KEY (org_id, file_object_id)
                    REFERENCES people_file_object (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_document_uploader_fk
                    FOREIGN KEY (org_id, uploaded_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT people_document_category_chk
                    CHECK (
                        category IN (
                            'contracts',
                            'tax_financial',
                            'certifications',
                            'identity',
                            'policy',
                            'avatar'
                        )
                    ),
                ADD CONSTRAINT people_document_visibility_chk
                    CHECK (visibility IN ('private', 'hr', 'finance', 'shared')),
                ADD CONSTRAINT people_document_status_chk
                    CHECK (
                        status IN (
                            'pending_scan',
                            'verified',
                            'pending_verification',
                            'expiring_soon',
                            'rejected',
                            'quarantined'
                        )
                    );

            CREATE INDEX people_document_org_emp_idx
                ON people_document (org_id, employee_id, deleted_at, id);

            ALTER TABLE people_onboarding_template_version
                ADD CONSTRAINT people_onb_tmpl_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_onb_tmpl_ver_uq UNIQUE (org_id, name, version_number),
                ADD CONSTRAINT people_onb_tmpl_status_chk CHECK (status IN ('active', 'archived'));

            ALTER TABLE people_onboarding_draft
                ADD CONSTRAINT people_onb_draft_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_onb_draft_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_onb_draft_tmpl_fk
                    FOREIGN KEY (org_id, template_version_id)
                    REFERENCES people_onboarding_template_version (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_onb_draft_emp_fk
                    FOREIGN KEY (org_id, submitted_employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_onb_draft_mode_chk
                    CHECK (mode IN ('quick_add', 'full_setup', 'invite', 'legacy')),
                ADD CONSTRAINT people_onb_draft_status_chk
                    CHECK (status IN ('draft', 'submitted', 'abandoned'));

            ALTER TABLE people_checklist_item
                ADD CONSTRAINT people_checklist_org_emp_key_uq UNIQUE (org_id, employee_id, item_key),
                ADD CONSTRAINT people_checklist_emp_fk
                    FOREIGN KEY (org_id, employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_checklist_status_chk
                    CHECK (status IN ('pending', 'completed', 'waived'));

            ALTER TABLE people_import_batch
                ADD CONSTRAINT people_import_batch_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT people_import_batch_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_import_batch_status_chk
                    CHECK (
                        status IN (
                            'staged',
                            'previewed',
                            'committing',
                            'completed',
                            'partial_failure'
                        )
                    );

            ALTER TABLE people_import_row
                ADD CONSTRAINT people_import_row_key_uq UNIQUE (org_id, batch_id, row_key),
                ADD CONSTRAINT people_import_row_idx_uq UNIQUE (org_id, batch_id, row_index),
                ADD CONSTRAINT people_import_row_batch_fk
                    FOREIGN KEY (org_id, batch_id)
                    REFERENCES people_import_batch (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT people_import_row_emp_fk
                    FOREIGN KEY (org_id, created_employee_id)
                    REFERENCES people_employee (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT people_import_row_status_chk
                    CHECK (status IN ('valid', 'invalid', 'committed', 'failed', 'skipped'));

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'people_employee',
                    'people_employment',
                    'people_employee_contact',
                    'people_employee_sensitive_profile',
                    'people_policy_acknowledgment',
                    'people_file_object',
                    'people_document',
                    'people_onboarding_template_version',
                    'people_onboarding_draft',
                    'people_checklist_item',
                    'people_import_batch',
                    'people_import_row'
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
                    'people_import_row',
                    'people_import_batch',
                    'people_checklist_item',
                    'people_onboarding_draft',
                    'people_onboarding_template_version',
                    'people_document',
                    'people_file_object',
                    'people_policy_acknowledgment',
                    'people_employee_sensitive_profile',
                    'people_employee_contact',
                    'people_employment',
                    'people_employee'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;
            DROP TRIGGER IF EXISTS people_employment_overlap_trg ON people_employment;
            DROP FUNCTION IF EXISTS people_guard_employment_overlap();
            """,
        ),
    ]
