"""Django ORM migration models for hiring (runtime queries use async psycopg SQL)."""

from __future__ import annotations

import uuid

from django.db import models


class JobOpening(models.Model):
    """Tenant-scoped requisition/vacancy lifecycle."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    code = models.CharField(max_length=40)
    title = models.CharField(max_length=160)
    department_id = models.UUIDField(null=True, blank=True)
    department_name = models.CharField(max_length=120, blank=True, default="")
    team_id = models.UUIDField(null=True, blank=True)
    work_model = models.CharField(max_length=24, default="hybrid")
    employment_type = models.CharField(max_length=24, default="full_time")
    location = models.CharField(max_length=120, blank=True, default="")
    headcount = models.IntegerField(default=1)
    salary_min = models.DecimalField(max_digits=20, decimal_places=6, null=True, blank=True)
    salary_max = models.DecimalField(max_digits=20, decimal_places=6, null=True, blank=True)
    currency = models.CharField(max_length=3, default="USD")
    status = models.CharField(max_length=24, default="draft")
    description = models.TextField(blank=True, default="")
    created_by_membership_id = models.UUIDField()
    opened_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hiring_job_opening"


class Candidate(models.Model):
    """External candidate identity strictly separate from employee and login identities."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    full_name = models.CharField(max_length=160)
    email = models.CharField(max_length=255)
    phone = models.CharField(max_length=40, blank=True, default="")
    location = models.CharField(max_length=120, blank=True, default="")
    source = models.CharField(max_length=64, default="Direct")
    resume_file_id = models.UUIDField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hiring_candidate"


class Application(models.Model):
    """Candidate application to one job opening with stage, offer, and onboarding linkage."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    job_opening_id = models.UUIDField()
    candidate_id = models.UUIDField()
    stage = models.CharField(max_length=24, default="applied")
    offered_salary = models.DecimalField(max_digits=20, decimal_places=6, null=True, blank=True)
    offered_currency = models.CharField(max_length=3, default="USD")
    offer_job_title = models.CharField(max_length=160, blank=True, default="")
    offer_department_id = models.UUIDField(null=True, blank=True)
    offer_team_id = models.UUIDField(null=True, blank=True)
    offer_work_model = models.CharField(max_length=24, default="hybrid")
    offer_employment_type = models.CharField(max_length=24, default="full_time")
    onboarded_draft_id = models.UUIDField(null=True, blank=True)
    onboarded_employee_id = models.UUIDField(null=True, blank=True)
    applied_at = models.DateTimeField(auto_now_add=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hiring_application"


class StageEvent(models.Model):
    """Append-only audit trail of stage transitions for an application."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    application_id = models.UUIDField()
    from_stage = models.CharField(max_length=24, blank=True, default="")
    to_stage = models.CharField(max_length=24)
    actor_membership_id = models.UUIDField()
    reason = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "hiring_stage_event"


class Interview(models.Model):
    """Scheduled interview tied to an application."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    application_id = models.UUIDField()
    title = models.CharField(max_length=200)
    interview_kind = models.CharField(max_length=24, default="screen")
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    timezone = models.CharField(max_length=64, default="UTC")
    location = models.CharField(max_length=200, blank=True, default="")
    meeting_link = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(max_length=24, default="scheduled")
    notes = models.TextField(blank=True, default="")
    created_by_membership_id = models.UUIDField()
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hiring_interview"


class InterviewParticipant(models.Model):
    """Explicit membership assignment, RSVP, and feedback for an interview."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    interview_id = models.UUIDField()
    membership_id = models.UUIDField()
    role = models.CharField(max_length=24, default="interviewer")
    response_status = models.CharField(max_length=24, default="pending")
    feedback = models.TextField(blank=True, default="")
    rating = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "hiring_interview_participant"
