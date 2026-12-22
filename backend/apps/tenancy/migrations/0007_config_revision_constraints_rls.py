"""Immutability triggers, constraints, and forced RLS for OrgConfigRevision."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0006_orgconfigrevision"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE tenancy_org_config_revision
                ADD CONSTRAINT tenancy_org_cfg_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_org_cfg_org_rev_uq UNIQUE (org_id, revision_number),
                ADD CONSTRAINT tenancy_org_cfg_status_chk
                    CHECK (status IN ('draft', 'published', 'superseded')),
                ADD CONSTRAINT tenancy_org_cfg_creator_fk
                    FOREIGN KEY (org_id, created_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT tenancy_org_cfg_publisher_fk
                    FOREIGN KEY (org_id, published_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL;

            CREATE OR REPLACE FUNCTION tenancy_guard_config_revision_update()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF OLD.status = 'superseded' THEN
                    RAISE EXCEPTION 'Superseded configuration revision % is immutable', OLD.id
                        USING ERRCODE = 'check_violation';
                END IF;

                IF OLD.status = 'published' THEN
                    IF NEW.status = 'superseded'
                       AND NEW.org_id = OLD.org_id
                       AND NEW.revision_number = OLD.revision_number
                       AND NEW.effective_date IS NOT DISTINCT FROM OLD.effective_date
                       AND NEW.settings_payload = OLD.settings_payload
                       AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
                       AND NEW.published_by_membership_id
                           IS NOT DISTINCT FROM OLD.published_by_membership_id THEN
                        RETURN NEW;
                    END IF;
                    RAISE EXCEPTION 'Published configuration revision % is immutable', OLD.id
                        USING ERRCODE = 'check_violation';
                END IF;

                RETURN NEW;
            END;
            $$;

            CREATE TRIGGER tenancy_org_cfg_immutable_update_trg
                BEFORE UPDATE ON tenancy_org_config_revision
                FOR EACH ROW
                EXECUTE FUNCTION tenancy_guard_config_revision_update();

            CREATE OR REPLACE FUNCTION tenancy_guard_config_revision_delete()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF OLD.status IN ('published', 'superseded')
                   AND EXISTS (SELECT 1 FROM tenancy_organization WHERE id = OLD.org_id) THEN
                    RAISE EXCEPTION 'Cannot delete published configuration revision %', OLD.id
                        USING ERRCODE = 'check_violation';
                END IF;
                RETURN NULL;
            END;
            $$;

            CREATE CONSTRAINT TRIGGER tenancy_org_cfg_immutable_delete_trg
                AFTER DELETE ON tenancy_org_config_revision
                DEFERRABLE INITIALLY IMMEDIATE
                FOR EACH ROW
                EXECUTE FUNCTION tenancy_guard_config_revision_delete();

            ALTER TABLE tenancy_org_config_revision ENABLE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_org_config_revision FORCE ROW LEVEL SECURITY;

            CREATE POLICY tenant_isolation_policy ON tenancy_org_config_revision
                USING (org_id = app_current_org_id())
                WITH CHECK (org_id = app_current_org_id());
            """,
            reverse_sql="""
            DROP POLICY IF EXISTS tenant_isolation_policy ON tenancy_org_config_revision;
            ALTER TABLE tenancy_org_config_revision NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_org_config_revision DISABLE ROW LEVEL SECURITY;
            DROP TRIGGER IF EXISTS tenancy_org_cfg_immutable_delete_trg
                ON tenancy_org_config_revision;
            DROP FUNCTION IF EXISTS tenancy_guard_config_revision_delete();
            DROP TRIGGER IF EXISTS tenancy_org_cfg_immutable_update_trg
                ON tenancy_org_config_revision;
            DROP FUNCTION IF EXISTS tenancy_guard_config_revision_update();
            ALTER TABLE tenancy_org_config_revision
                DROP CONSTRAINT IF EXISTS tenancy_org_cfg_publisher_fk,
                DROP CONSTRAINT IF EXISTS tenancy_org_cfg_creator_fk,
                DROP CONSTRAINT IF EXISTS tenancy_org_cfg_status_chk,
                DROP CONSTRAINT IF EXISTS tenancy_org_cfg_org_rev_uq,
                DROP CONSTRAINT IF EXISTS tenancy_org_cfg_org_id_uq;
            """,
        ),
    ]
