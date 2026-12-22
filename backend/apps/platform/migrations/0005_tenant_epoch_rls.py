"""Enable forced RLS on platform_tenant_epoch."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("platform", "0004_tenantcacheepoch"),
        ("tenancy", "0005_tenant_rls"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE platform_tenant_epoch ENABLE ROW LEVEL SECURITY;
            ALTER TABLE platform_tenant_epoch FORCE ROW LEVEL SECURITY;
            CREATE POLICY tenant_isolation_policy ON platform_tenant_epoch
                USING (org_id = app_current_org_id())
                WITH CHECK (org_id = app_current_org_id());
            """,
            reverse_sql="""
            DROP POLICY IF EXISTS tenant_isolation_policy ON platform_tenant_epoch;
            ALTER TABLE platform_tenant_epoch NO FORCE ROW LEVEL SECURITY;
            ALTER TABLE platform_tenant_epoch DISABLE ROW LEVEL SECURITY;
            """,
        ),
    ]
