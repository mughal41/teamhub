"""Migration models for organizations, memberships, teams, and supervision."""

from __future__ import annotations

import uuid

from django.db import models


class Organization(models.Model):
    """Tenant organization boundary."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(max_length=100, unique=True)
    name = models.CharField(max_length=200)
    status = models.CharField(max_length=32, default="active")
    timezone = models.CharField(max_length=64, default="UTC")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_organization"


class Membership(models.Model):
    """User membership within a specific tenant organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    user = models.ForeignKey("identity.User", on_delete=models.CASCADE, db_column="user_id")
    status = models.CharField(max_length=32, default="active")
    is_org_admin = models.BooleanField(default=False)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_membership"


class Invite(models.Model):
    """Pending or completed tenant membership invitation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    email = models.EmailField(max_length=320)
    invited_by_membership_id = models.UUIDField(null=True, blank=True)
    status = models.CharField(max_length=32, default="pending")
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_invite"


class Department(models.Model):
    """Organization department."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    name = models.CharField(max_length=120)
    code = models.CharField(max_length=40, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_department"


class Team(models.Model):
    """Organization team optionally scoped to a department."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    department_id = models.UUIDField(null=True, blank=True)
    name = models.CharField(max_length=120)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_team"


class TeamAssignment(models.Model):
    """Effective-dated membership-to-team assignment within one organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    membership_id = models.UUIDField()
    team_id = models.UUIDField()
    is_primary = models.BooleanField(default=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_team_assignment"


class SupervisionAssignment(models.Model):
    """Effective-dated acyclic supervision edge within one organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    supervisor_membership_id = models.UUIDField()
    subordinate_membership_id = models.UUIDField()
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_supervision_assignment"


class RoleTemplate(models.Model):
    """Organization-scoped role template (system preset or delegated custom sub-role)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    slug = models.SlugField(max_length=80)
    name = models.CharField(max_length=120)
    is_system = models.BooleanField(default=False)
    parent_template_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_role_template"


class RoleVersion(models.Model):
    """Immutable versioned capability set and delegation ceiling for a role template."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    role_template_id = models.UUIDField()
    version_number = models.IntegerField(default=1)
    capabilities = models.JSONField(default=dict)
    delegation_ceiling = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tenancy_role_version"


class RoleGrant(models.Model):
    """Effective-dated assignment of a RoleVersion to a tenant membership."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    membership_id = models.UUIDField()
    role_version_id = models.UUIDField()
    granted_by_membership_id = models.UUIDField(null=True, blank=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tenancy_role_grant"


class CapabilityGrant(models.Model):
    """Explicit fine-grained capability grant on a tenant membership."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    membership_id = models.UUIDField()
    capability = models.CharField(max_length=100)
    scope = models.CharField(max_length=32)
    granted_by_membership_id = models.UUIDField(null=True, blank=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "tenancy_capability_grant"


class OrgConfigRevision(models.Model):
    """Versioned, effective-dated, immutable-when-published organization configuration."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey(Organization, on_delete=models.CASCADE, db_column="org_id")
    revision_number = models.IntegerField()
    status = models.CharField(max_length=24, default="draft")
    effective_date = models.DateField(null=True, blank=True)
    settings_payload = models.JSONField(default=dict)
    version = models.IntegerField(default=1)
    created_by_membership_id = models.UUIDField(null=True, blank=True)
    published_by_membership_id = models.UUIDField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "tenancy_org_config_revision"
