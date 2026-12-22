"""Enable and force PostgreSQL Row-Level Security on all tenant tables."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0004_role_constraints"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            CREATE OR REPLACE FUNCTION app_current_org_id()
            RETURNS uuid
            LANGUAGE sql
            STABLE
            AS $$
                SELECT NULLIF(current_setting('app.current_org_id', true), '')::uuid;
            $$;

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'tenancy_department',
                    'tenancy_team',
                    'tenancy_team_assignment',
                    'tenancy_supervision_assignment',
                    'tenancy_role_template',
                    'tenancy_role_version',
                    'tenancy_role_grant',
                    'tenancy_capability_grant'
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

            ALTER TABLE tenancy_membership ENABLE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_membership FORCE ROW LEVEL SECURITY;

            CREATE POLICY tenancy_membership_tenant_policy ON tenancy_membership
                USING (org_id = app_current_org_id())
                WITH CHECK (org_id = app_current_org_id());

            CREATE POLICY tenancy_membership_bootstrap_select ON tenancy_membership
                FOR SELECT
                USING (
                    user_id = NULLIF(current_setting('app.bootstrap_user_id', true), '')::uuid
                );

            ALTER TABLE tenancy_invite ENABLE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_invite FORCE ROW LEVEL SECURITY;

            CREATE POLICY tenancy_invite_tenant_policy ON tenancy_invite
                USING (org_id = app_current_org_id())
                WITH CHECK (org_id = app_current_org_id());

            CREATE POLICY tenancy_invite_bootstrap_select ON tenancy_invite
                FOR SELECT
                USING (
                    id = NULLIF(current_setting('app.bootstrap_invite_id', true), '')::uuid
                );

            CREATE POLICY tenancy_invite_bootstrap_update ON tenancy_invite
                FOR UPDATE
                USING (
                    id = NULLIF(current_setting('app.bootstrap_invite_id', true), '')::uuid
                )
                WITH CHECK (
                    id = NULLIF(current_setting('app.bootstrap_invite_id', true), '')::uuid
                );
            """,
            reverse_sql="""
            DROP POLICY IF EXISTS tenancy_invite_bootstrap_update ON tenancy_invite;
            DROP POLICY IF EXISTS tenancy_invite_bootstrap_select ON tenancy_invite;
            DROP POLICY IF EXISTS tenancy_invite_tenant_policy ON tenancy_invite;
            ALTER TABLE tenancy_invite NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_invite DISABLE ROW LEVEL SECURITY;

            DROP POLICY IF EXISTS tenancy_membership_bootstrap_select ON tenancy_membership;
            DROP POLICY IF EXISTS tenancy_membership_tenant_policy ON tenancy_membership;
            ALTER TABLE tenancy_membership NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE tenancy_membership DISABLE ROW LEVEL SECURITY;

            DO $$
            DECLARE
                tbl text;
            BEGIN
                FOREACH tbl IN ARRAY ARRAY[
                    'tenancy_department',
                    'tenancy_team',
                    'tenancy_team_assignment',
                    'tenancy_supervision_assignment',
                    'tenancy_role_template',
                    'tenancy_role_version',
                    'tenancy_role_grant',
                    'tenancy_capability_grant'
                ]
                LOOP
                    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
                    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', tbl);
                    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
                END LOOP;
            END
            $$;

            DROP FUNCTION IF EXISTS app_current_org_id();
            """,
        ),
    ]
