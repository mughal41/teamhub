"""Migration models for employees, profiles, documents, policy acks, and onboarding."""

from __future__ import annotations

import uuid

from django.db import models


class Employee(models.Model):
    """Organization-scoped employee record separated from global login identity."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    membership_id = models.UUIDField(null=True, blank=True)
    employee_number = models.CharField(max_length=40)
    full_name = models.CharField(max_length=160)
    preferred_name = models.CharField(max_length=120, blank=True, default="")
    work_email = models.EmailField(max_length=320)
    job_title = models.CharField(max_length=160, blank=True, default="")
    department_id = models.UUIDField(null=True, blank=True)
    primary_team_id = models.UUIDField(null=True, blank=True)
    work_model = models.CharField(max_length=32, default="onsite")
    employment_type = models.CharField(max_length=32, default="full_time")
    status = models.CharField(max_length=32, default="active")
    hire_date = models.DateField()
    termination_date = models.DateField(null=True, blank=True)
    location = models.CharField(max_length=160, blank=True, default="")
    avatar_file_id = models.UUIDField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_employee"


class Employment(models.Model):
    """Effective-dated employment and assignment interval for an employee."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    employment_type = models.CharField(max_length=32, default="full_time")
    job_title = models.CharField(max_length=160, blank=True, default="")
    department_id = models.UUIDField(null=True, blank=True)
    team_id = models.UUIDField(null=True, blank=True)
    manager_membership_id = models.UUIDField(null=True, blank=True)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    change_reason = models.TextField(blank=True, default="")
    created_by_membership_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_employment"


class EmployeeContact(models.Model):
    """Personal contact information strictly restricted to self and HR."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    personal_email = models.EmailField(max_length=320, blank=True, default="")
    phone = models.CharField(max_length=64, blank=True, default="")
    alternate_phone = models.CharField(max_length=64, blank=True, default="")
    residential_address = models.TextField(blank=True, default="")
    city = models.CharField(max_length=120, blank=True, default="")
    country = models.CharField(max_length=120, blank=True, default="")
    emergency_contact_name = models.CharField(max_length=160, blank=True, default="")
    emergency_contact_phone = models.CharField(max_length=64, blank=True, default="")
    emergency_contact_relation = models.CharField(max_length=80, blank=True, default="")
    social_linkedin = models.CharField(max_length=255, blank=True, default="")
    social_x = models.CharField(max_length=255, blank=True, default="")
    dob = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=32, blank=True, default="")
    version = models.IntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_employee_contact"


class EmployeeSensitiveProfile(models.Model):
    """Payroll identity and restricted HR/Finance metadata separated from directory rows."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    national_id_last4 = models.CharField(max_length=16, blank=True, default="")
    tax_identifier_masked = models.CharField(max_length=32, blank=True, default="")
    bank_name = models.CharField(max_length=120, blank=True, default="")
    bank_account_last4 = models.CharField(max_length=16, blank=True, default="")
    payroll_currency = models.CharField(max_length=8, default="USD")
    base_salary_amount = models.DecimalField(max_digits=20, decimal_places=6, null=True, blank=True)
    pay_frequency = models.CharField(max_length=32, default="monthly")
    compliance_notes = models.TextField(blank=True, default="")
    version = models.IntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_employee_sensitive_profile"


class PolicyAcknowledgment(models.Model):
    """Immutable timestamped policy acknowledgment by an actor for a policy version."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    membership_id = models.UUIDField()
    policy_code = models.CharField(max_length=80)
    policy_title = models.CharField(max_length=200)
    policy_version = models.CharField(max_length=40)
    acknowledged_by_user_id = models.UUIDField()
    acknowledged_at = models.DateTimeField()
    ip_address = models.CharField(max_length=64, blank=True, default="")
    user_agent = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "people_policy_acknowledgment"


class FileObject(models.Model):
    """Quarantined-until-scanned private storage metadata for uploaded files."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    owner_membership_id = models.UUIDField()
    employee_id = models.UUIDField(null=True, blank=True)
    object_key = models.CharField(max_length=320, unique=True)
    bucket = models.CharField(max_length=120)
    original_filename = models.CharField(max_length=255)
    content_type = models.CharField(max_length=120)
    size_bytes = models.BigIntegerField()
    sha256_hex = models.CharField(max_length=64, blank=True, default="")
    status = models.CharField(max_length=32, default="pending_upload")
    scanner_verdict = models.CharField(max_length=64, blank=True, default="")
    scanned_at = models.DateTimeField(null=True, blank=True)
    uploaded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_file_object"


class Document(models.Model):
    """Permission-scoped employee/company document metadata pointing to a FileObject."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField(null=True, blank=True)
    file_object_id = models.UUIDField()
    uploaded_by_membership_id = models.UUIDField()
    title = models.CharField(max_length=200)
    category = models.CharField(max_length=40, default="contracts")
    tag = models.CharField(max_length=64, blank=True, default="")
    visibility = models.CharField(max_length=32, default="private")
    status = models.CharField(max_length=32, default="pending_scan")
    expires_on = models.DateField(null=True, blank=True)
    internal_only = models.BooleanField(default=False)
    deleted_at = models.DateTimeField(null=True, blank=True)
    deleted_by_membership_id = models.UUIDField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_document"


class OnboardingTemplateVersion(models.Model):
    """Versioned organization onboarding template defining checklists and defaults."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    name = models.CharField(max_length=120)
    version_number = models.IntegerField(default=1)
    status = models.CharField(max_length=32, default="active")
    required_documents = models.JSONField(default=list)
    required_policies = models.JSONField(default=list)
    default_fields = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "people_onboarding_template_version"


class OnboardingDraft(models.Model):
    """Versioned onboarding draft persisted strictly server-side with optimistic locking."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    created_by_membership_id = models.UUIDField()
    template_version_id = models.UUIDField(null=True, blank=True)
    mode = models.CharField(max_length=32, default="quick_add")
    current_step = models.IntegerField(default=1)
    status = models.CharField(max_length=32, default="draft")
    payload = models.JSONField(default=dict)
    submitted_employee_id = models.UUIDField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_onboarding_draft"


class ChecklistItem(models.Model):
    """Per-employee onboarding and compliance checklist item."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    employee_id = models.UUIDField()
    item_key = models.CharField(max_length=80)
    title = models.CharField(max_length=200)
    category = models.CharField(max_length=40, default="policy")
    status = models.CharField(max_length=32, default="pending")
    completed_by_membership_id = models.UUIDField(null=True, blank=True)
    waived_reason = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_checklist_item"


class ImportBatch(models.Model):
    """Staged spreadsheet/CSV batch onboarding import job."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    created_by_membership_id = models.UUIDField()
    file_name = models.CharField(max_length=200)
    template_version_id = models.UUIDField(null=True, blank=True)
    shared_config = models.JSONField(default=dict)
    status = models.CharField(max_length=32, default="staged")
    total_rows = models.IntegerField(default=0)
    valid_rows = models.IntegerField(default=0)
    invalid_rows = models.IntegerField(default=0)
    committed_rows = models.IntegerField(default=0)
    job_id = models.UUIDField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_import_batch"


class ImportRow(models.Model):
    """Per-row dry-run diagnostics and resumable idempotent commit tracking."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    batch_id = models.UUIDField()
    row_index = models.IntegerField()
    row_key = models.CharField(max_length=120)
    raw_payload = models.JSONField(default=dict)
    normalized_payload = models.JSONField(default=dict)
    status = models.CharField(max_length=32, default="invalid")
    diagnostics = models.JSONField(default=list)
    created_employee_id = models.UUIDField(null=True, blank=True)
    error_message = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people_import_row"
