"""PostgreSQL composite FKs, partial unique indexes, and integrity triggers for tenancy."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE tenancy_membership
                ADD CONSTRAINT tenancy_membership_org_user_uq UNIQUE (org_id, user_id),
                ADD CONSTRAINT tenancy_membership_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_membership_status_chk
                    CHECK (status IN ('pending', 'active', 'suspended', 'revoked'));

            ALTER TABLE tenancy_invite
                ADD CONSTRAINT tenancy_invite_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_invite_status_chk
                    CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
                ADD CONSTRAINT tenancy_invite_inviter_fk
                    FOREIGN KEY (org_id, invited_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL;

            CREATE UNIQUE INDEX tenancy_invite_pending_email_uq
                ON tenancy_invite (org_id, LOWER(email))
                WHERE status = 'pending';

            ALTER TABLE tenancy_department
                ADD CONSTRAINT tenancy_department_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_department_org_name_uq UNIQUE (org_id, name);

            ALTER TABLE tenancy_team
                ADD CONSTRAINT tenancy_team_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_team_org_name_uq UNIQUE (org_id, name),
                ADD CONSTRAINT tenancy_team_dept_fk
                    FOREIGN KEY (org_id, department_id)
                    REFERENCES tenancy_department (org_id, id)
                    ON DELETE SET NULL;

            ALTER TABLE tenancy_team_assignment
                ADD CONSTRAINT tenancy_team_assignment_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_team_assignment_member_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_team_assignment_team_fk
                    FOREIGN KEY (org_id, team_id)
                    REFERENCES tenancy_team (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_team_assignment_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from);

            CREATE UNIQUE INDEX tenancy_team_assignment_primary_uq
                ON tenancy_team_assignment (org_id, membership_id)
                WHERE is_primary = true AND effective_to IS NULL;

            ALTER TABLE tenancy_supervision_assignment
                ADD CONSTRAINT tenancy_supervision_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_supervision_supervisor_fk
                    FOREIGN KEY (org_id, supervisor_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_supervision_subordinate_fk
                    FOREIGN KEY (org_id, subordinate_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_supervision_no_self_chk
                    CHECK (supervisor_membership_id <> subordinate_membership_id),
                ADD CONSTRAINT tenancy_supervision_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from);

            CREATE UNIQUE INDEX tenancy_supervision_active_edge_uq
                ON tenancy_supervision_assignment (
                    org_id, supervisor_membership_id, subordinate_membership_id
                )
                WHERE effective_to IS NULL;

            CREATE OR REPLACE FUNCTION tenancy_guard_last_admin()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF OLD.is_org_admin AND OLD.status = 'active' THEN
                    IF TG_OP = 'UPDATE'
                       AND NEW.org_id = OLD.org_id
                       AND NEW.is_org_admin
                       AND NEW.status = 'active' THEN
                        RETURN NEW;
                    END IF;

                    IF EXISTS (SELECT 1 FROM tenancy_organization WHERE id = OLD.org_id)
                       AND NOT EXISTS (
                           SELECT 1
                           FROM tenancy_membership
                           WHERE org_id = OLD.org_id
                             AND id <> OLD.id
                             AND is_org_admin = true
                             AND status = 'active'
                       ) THEN
                        RAISE EXCEPTION
                            'Cannot remove or deactivate the last active org administrator for %',
                            OLD.org_id
                            USING ERRCODE = 'check_violation';
                    END IF;
                END IF;
                RETURN NULL;
            END;
            $$;

            CREATE CONSTRAINT TRIGGER tenancy_membership_last_admin_trg
                AFTER UPDATE OR DELETE ON tenancy_membership
                DEFERRABLE INITIALLY IMMEDIATE
                FOR EACH ROW
                EXECUTE FUNCTION tenancy_guard_last_admin();

            CREATE OR REPLACE FUNCTION tenancy_guard_supervision_cycle()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            DECLARE
                has_cycle boolean;
            BEGIN
                IF NEW.effective_to IS NOT NULL THEN
                    RETURN NEW;
                END IF;

                WITH RECURSIVE chain(member_id) AS (
                    SELECT NEW.subordinate_membership_id
                    UNION
                    SELECT sa.subordinate_membership_id
                    FROM tenancy_supervision_assignment sa
                    JOIN chain c ON sa.supervisor_membership_id = c.member_id
                    WHERE sa.org_id = NEW.org_id
                      AND sa.effective_to IS NULL
                      AND sa.id <> NEW.id
                )
                SELECT EXISTS (
                    SELECT 1 FROM chain WHERE member_id = NEW.supervisor_membership_id
                ) INTO has_cycle;

                IF has_cycle THEN
                    RAISE EXCEPTION
                        'Supervision cycle detected in organization %',
                        NEW.org_id
                        USING ERRCODE = 'check_violation';
                END IF;

                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER tenancy_supervision_no_cycle_trg
                BEFORE INSERT OR UPDATE ON tenancy_supervision_assignment
                FOR EACH ROW
                EXECUTE FUNCTION tenancy_guard_supervision_cycle();
            """,
            reverse_sql="""
            DROP TRIGGER IF EXISTS tenancy_supervision_no_cycle_trg
                ON tenancy_supervision_assignment;
            DROP FUNCTION IF EXISTS tenancy_guard_supervision_cycle();
            DROP TRIGGER IF EXISTS tenancy_membership_last_admin_trg ON tenancy_membership;
            DROP FUNCTION IF EXISTS tenancy_guard_last_admin();
            DROP INDEX IF EXISTS tenancy_supervision_active_edge_uq;
            ALTER TABLE tenancy_supervision_assignment
                DROP CONSTRAINT IF EXISTS tenancy_supervision_dates_chk,
                DROP CONSTRAINT IF EXISTS tenancy_supervision_no_self_chk,
                DROP CONSTRAINT IF EXISTS tenancy_supervision_subordinate_fk,
                DROP CONSTRAINT IF EXISTS tenancy_supervision_supervisor_fk,
                DROP CONSTRAINT IF EXISTS tenancy_supervision_org_id_uq;
            DROP INDEX IF EXISTS tenancy_team_assignment_primary_uq;
            ALTER TABLE tenancy_team_assignment
                DROP CONSTRAINT IF EXISTS tenancy_team_assignment_dates_chk,
                DROP CONSTRAINT IF EXISTS tenancy_team_assignment_team_fk,
                DROP CONSTRAINT IF EXISTS tenancy_team_assignment_member_fk,
                DROP CONSTRAINT IF EXISTS tenancy_team_assignment_org_id_uq;
            ALTER TABLE tenancy_team
                DROP CONSTRAINT IF EXISTS tenancy_team_dept_fk,
                DROP CONSTRAINT IF EXISTS tenancy_team_org_name_uq,
                DROP CONSTRAINT IF EXISTS tenancy_team_org_id_uq;
            ALTER TABLE tenancy_department
                DROP CONSTRAINT IF EXISTS tenancy_department_org_name_uq,
                DROP CONSTRAINT IF EXISTS tenancy_department_org_id_uq;
            DROP INDEX IF EXISTS tenancy_invite_pending_email_uq;
            ALTER TABLE tenancy_invite
                DROP CONSTRAINT IF EXISTS tenancy_invite_inviter_fk,
                DROP CONSTRAINT IF EXISTS tenancy_invite_status_chk,
                DROP CONSTRAINT IF EXISTS tenancy_invite_org_id_uq;
            ALTER TABLE tenancy_membership
                DROP CONSTRAINT IF EXISTS tenancy_membership_status_chk,
                DROP CONSTRAINT IF EXISTS tenancy_membership_org_id_uq,
                DROP CONSTRAINT IF EXISTS tenancy_membership_org_user_uq;
            """,
        ),
    ]
