"""Composite FKs and integrity constraints for roles and capability grants."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0003_capabilitygrant_rolegrant_roletemplate_roleversion"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            ALTER TABLE tenancy_role_template
                ADD CONSTRAINT tenancy_role_template_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_role_template_org_slug_uq UNIQUE (org_id, slug),
                ADD CONSTRAINT tenancy_role_template_parent_fk
                    FOREIGN KEY (org_id, parent_template_id)
                    REFERENCES tenancy_role_template (org_id, id)
                    ON DELETE RESTRICT;

            ALTER TABLE tenancy_role_version
                ADD CONSTRAINT tenancy_role_version_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_role_version_tmpl_ver_uq
                    UNIQUE (org_id, role_template_id, version_number),
                ADD CONSTRAINT tenancy_role_version_tmpl_fk
                    FOREIGN KEY (org_id, role_template_id)
                    REFERENCES tenancy_role_template (org_id, id)
                    ON DELETE CASCADE;

            ALTER TABLE tenancy_role_grant
                ADD CONSTRAINT tenancy_role_grant_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_role_grant_member_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_role_grant_version_fk
                    FOREIGN KEY (org_id, role_version_id)
                    REFERENCES tenancy_role_version (org_id, id)
                    ON DELETE RESTRICT,
                ADD CONSTRAINT tenancy_role_grant_grantor_fk
                    FOREIGN KEY (org_id, granted_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT tenancy_role_grant_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from);

            ALTER TABLE tenancy_capability_grant
                ADD CONSTRAINT tenancy_capability_grant_org_id_uq UNIQUE (org_id, id),
                ADD CONSTRAINT tenancy_capability_grant_member_fk
                    FOREIGN KEY (org_id, membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE CASCADE,
                ADD CONSTRAINT tenancy_capability_grant_grantor_fk
                    FOREIGN KEY (org_id, granted_by_membership_id)
                    REFERENCES tenancy_membership (org_id, id)
                    ON DELETE SET NULL,
                ADD CONSTRAINT tenancy_capability_grant_scope_chk
                    CHECK (scope IN ('self', 'assigned_juniors', 'team', 'org')),
                ADD CONSTRAINT tenancy_capability_grant_dates_chk
                    CHECK (effective_to IS NULL OR effective_to >= effective_from);
            """,
            reverse_sql="""
            ALTER TABLE tenancy_capability_grant
                DROP CONSTRAINT IF EXISTS tenancy_capability_grant_dates_chk,
                DROP CONSTRAINT IF EXISTS tenancy_capability_grant_scope_chk,
                DROP CONSTRAINT IF EXISTS tenancy_capability_grant_grantor_fk,
                DROP CONSTRAINT IF EXISTS tenancy_capability_grant_member_fk,
                DROP CONSTRAINT IF EXISTS tenancy_capability_grant_org_id_uq;
            ALTER TABLE tenancy_role_grant
                DROP CONSTRAINT IF EXISTS tenancy_role_grant_dates_chk,
                DROP CONSTRAINT IF EXISTS tenancy_role_grant_grantor_fk,
                DROP CONSTRAINT IF EXISTS tenancy_role_grant_version_fk,
                DROP CONSTRAINT IF EXISTS tenancy_role_grant_member_fk,
                DROP CONSTRAINT IF EXISTS tenancy_role_grant_org_id_uq;
            ALTER TABLE tenancy_role_version
                DROP CONSTRAINT IF EXISTS tenancy_role_version_tmpl_fk,
                DROP CONSTRAINT IF EXISTS tenancy_role_version_tmpl_ver_uq,
                DROP CONSTRAINT IF EXISTS tenancy_role_version_org_id_uq;
            ALTER TABLE tenancy_role_template
                DROP CONSTRAINT IF EXISTS tenancy_role_template_parent_fk,
                DROP CONSTRAINT IF EXISTS tenancy_role_template_org_slug_uq,
                DROP CONSTRAINT IF EXISTS tenancy_role_template_org_id_uq;
            """,
        ),
    ]
