"""Constraints, append-only audit triggers, and forced RLS for platform operations."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("platform", "0002_idempotencyrecord_job_outboxevent_auditevent_and_more"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE platform_audit_event
                ADD CONSTRAINT platform_audit_classification_chk
                    CHECK (classification IN ('admin', 'security', 'hr', 'finance'));

            CREATE OR REPLACE FUNCTION platform_guard_audit_append_only_update()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                RAISE EXCEPTION 'Audit event % is append-only and cannot be modified', OLD.id
                    USING ERRCODE = 'check_violation';
            END;
            $$;

            CREATE TRIGGER platform_audit_no_update_trg
                BEFORE UPDATE ON platform_audit_event
                FOR EACH ROW
                EXECUTE FUNCTION platform_guard_audit_append_only_update();

            CREATE OR REPLACE FUNCTION platform_guard_audit_append_only_delete()
            RETURNS trigger
            LANGUAGE plpgsql
            AS $$
            BEGIN
                IF EXISTS (SELECT 1 FROM tenancy_organization WHERE id = OLD.org_id) THEN
                    RAISE EXCEPTION 'Audit event % is append-only and cannot be deleted', OLD.id
                        USING ERRCODE = 'check_violation';
                END IF;
                RETURN NULL;
            END;
            $$;

            CREATE CONSTRAINT TRIGGER platform_audit_immutable_delete_trg
                AFTER DELETE ON platform_audit_event
                DEFERRABLE INITIALLY IMMEDIATE
                FOR EACH ROW
                EXECUTE FUNCTION platform_guard_audit_append_only_delete();

            ALTER TABLE platform_idempotency_record
                ADD CONSTRAINT platform_idempotency_scope_uq
                    UNIQUE (org_id, actor_membership_id, command_name, idempotency_key),
                ADD CONSTRAINT platform_idempotency_status_chk
                    CHECK (status IN ('in_progress', 'completed'));

            ALTER TABLE platform_job
                ADD CONSTRAINT platform_job_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT platform_job_status_chk
                    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'dead_letter'));

            ALTER TABLE platform_job_dispatch
                ADD CONSTRAINT platform_job_dispatch_status_chk
                    CHECK (status IN ('queued', 'running', 'done'));

            ALTER TABLE platform_outbox_event
                ADD CONSTRAINT platform_outbox_logical_uq UNIQUE (org_id, logical_event_id),
                ADD CONSTRAINT platform_outbox_status_chk
                    CHECK (status IN ('pending', 'dispatched', 'failed'));

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'platform_audit_event',
                    'platform_idempotency_record',
                    'platform_job',
                    'platform_outbox_event'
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
                    'platform_audit_event',
                    'platform_idempotency_record',
                    'platform_job',
                    'platform_outbox_event'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;

            ALTER TABLE platform_outbox_event
                DROP CONSTRAINT IF EXISTS platform_outbox_status_chk,
                DROP CONSTRAINT IF EXISTS platform_outbox_logical_uq;
            ALTER TABLE platform_job_dispatch
                DROP CONSTRAINT IF EXISTS platform_job_dispatch_status_chk;
            ALTER TABLE platform_job
                DROP CONSTRAINT IF EXISTS platform_job_status_chk,
                DROP CONSTRAINT IF EXISTS platform_job_org_id_uq;
            ALTER TABLE platform_idempotency_record
                DROP CONSTRAINT IF EXISTS platform_idempotency_status_chk,
                DROP CONSTRAINT IF EXISTS platform_idempotency_scope_uq;
            DROP TRIGGER IF EXISTS platform_audit_immutable_delete_trg ON platform_audit_event;
            DROP FUNCTION IF EXISTS platform_guard_audit_append_only_delete();
            DROP TRIGGER IF EXISTS platform_audit_no_update_trg ON platform_audit_event;
            DROP FUNCTION IF EXISTS platform_guard_audit_append_only_update();
            ALTER TABLE platform_audit_event
                DROP CONSTRAINT IF EXISTS platform_audit_classification_chk;
            """,
        ),
    ]
