"""Composite tenant FKs, actor-specific receipt uniqueness, and forced RLS for collaboration."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("collaboration", "0001_initial"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE collab_task
                ADD CONSTRAINT collab_task_creator_fk
                    FOREIGN KEY (org_id, creator_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_task_assignee_fk
                    FOREIGN KEY (org_id, assignee_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_task_team_fk
                    FOREIGN KEY (org_id, team_id)
                    REFERENCES tenancy_team (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT collab_task_priority_chk
                    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
                ADD CONSTRAINT collab_task_status_chk
                    CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled'));

            CREATE INDEX collab_task_org_assignee_idx
                ON collab_task (org_id, assignee_membership_id, status, due_date);

            ALTER TABLE collab_calendar_event
                ADD CONSTRAINT collab_event_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT collab_event_creator_fk
                    FOREIGN KEY (org_id, creator_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_event_team_fk
                    FOREIGN KEY (org_id, team_id)
                    REFERENCES tenancy_team (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT collab_event_vis_chk
                    CHECK (visibility IN ('participants', 'team', 'org')),
                ADD CONSTRAINT collab_event_dates_chk CHECK (ends_at > starts_at),
                ADD CONSTRAINT collab_event_status_chk
                    CHECK (status IN ('scheduled', 'cancelled'));

            ALTER TABLE collab_event_participant
                ADD CONSTRAINT collab_ev_part_uq UNIQUE (org_id, event_id, membership_id),
                ADD CONSTRAINT collab_ev_part_ev_fk
                    FOREIGN KEY (org_id, event_id)
                    REFERENCES collab_calendar_event (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_ev_part_mem_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_ev_part_rsvp_chk
                    CHECK (rsvp_status IN ('invited', 'accepted', 'declined', 'tentative'));

            ALTER TABLE collab_inbox_thread
                ADD CONSTRAINT collab_thread_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT collab_thread_creator_fk
                    FOREIGN KEY (org_id, creator_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE collab_inbox_recipient
                ADD CONSTRAINT collab_rec_uq UNIQUE (org_id, thread_id, membership_id),
                ADD CONSTRAINT collab_rec_thread_fk
                    FOREIGN KEY (org_id, thread_id)
                    REFERENCES collab_inbox_thread (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_rec_mem_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE collab_inbox_message
                ADD CONSTRAINT collab_msg_thread_fk
                    FOREIGN KEY (org_id, thread_id)
                    REFERENCES collab_inbox_thread (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_msg_sender_fk
                    FOREIGN KEY (org_id, sender_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE collab_notification_preference
                ADD CONSTRAINT collab_notif_pref_mem_uq UNIQUE (org_id, membership_id),
                ADD CONSTRAINT collab_notif_pref_mem_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_notif_pref_freq_chk
                    CHECK (frequency IN ('immediate', 'daily', 'weekly'));

            ALTER TABLE collab_notification
                ADD CONSTRAINT collab_notif_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT collab_notif_logical_rec_uq
                    UNIQUE (org_id, logical_event_id, recipient_membership_id),
                ADD CONSTRAINT collab_notif_rec_fk
                    FOREIGN KEY (org_id, recipient_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_notif_cat_chk
                    CHECK (category IN ('requests', 'attendance', 'leave', 'tasks', 'messages', 'system'));

            ALTER TABLE collab_delivery_attempt
                ADD CONSTRAINT collab_deliv_notif_fk
                    FOREIGN KEY (org_id, notification_id)
                    REFERENCES collab_notification (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT collab_deliv_status_chk
                    CHECK (status IN ('pending', 'sent', 'failed', 'dead_letter'));

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'collab_task',
                    'collab_calendar_event',
                    'collab_event_participant',
                    'collab_inbox_thread',
                    'collab_inbox_recipient',
                    'collab_inbox_message',
                    'collab_notification_preference',
                    'collab_notification',
                    'collab_delivery_attempt'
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
                    'collab_delivery_attempt',
                    'collab_notification',
                    'collab_notification_preference',
                    'collab_inbox_message',
                    'collab_inbox_recipient',
                    'collab_inbox_thread',
                    'collab_event_participant',
                    'collab_calendar_event',
                    'collab_task'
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
