"""Django ORM migration models for reviews (runtime queries use async psycopg SQL)."""

from __future__ import annotations

import uuid

from django.db import models


class ReviewCycle(models.Model):
    """Performance appraisal cycle with draft/active/closed lifecycle."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    name = models.CharField(max_length=160)
    period_kind = models.CharField(max_length=24, default="quarterly")
    period_label = models.CharField(max_length=40)
    starts_on = models.DateField()
    ends_on = models.DateField()
    status = models.CharField(max_length=24, default="draft")
    created_by_membership_id = models.UUIDField()
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reviews_cycle"


class ReviewAssignment(models.Model):
    """Scoped reviewer assignment binding reviewer membership to subject employee for a cycle."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    cycle_id = models.UUIDField()
    subject_employee_id = models.UUIDField()
    reviewer_membership_id = models.UUIDField()
    reviewer_stage = models.CharField(max_length=24, default="lead")
    status = models.CharField(max_length=24, default="assigned")
    due_on = models.DateField(null=True, blank=True)
    assigned_by_membership_id = models.UUIDField()
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reviews_assignment"


class ReviewRecord(models.Model):
    """Consolidated employee review for one cycle with selective publication."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    cycle_id = models.UUIDField()
    employee_id = models.UUIDField()
    status = models.CharField(max_length=24, default="draft")
    overall_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    rating_label = models.CharField(max_length=64, blank=True, default="")
    teamwork_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    quality_score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    problem_solving_score = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True
    )
    time_management_score = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True
    )
    public_summary = models.TextField(blank=True, default="")
    private_calibration_note = models.TextField(blank=True, default="")
    published_at = models.DateTimeField(null=True, blank=True)
    published_by_membership_id = models.UUIDField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reviews_record"


class ReviewAnswer(models.Model):
    """Per-reviewer draft/submitted answers and private vs shared comments."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    review_id = models.UUIDField()
    assignment_id = models.UUIDField()
    reviewer_stage = models.CharField(max_length=24, default="lead")
    author_membership_id = models.UUIDField()
    scores_json = models.JSONField(default=dict)
    private_comment = models.TextField(blank=True, default="")
    shared_comment = models.TextField(blank=True, default="")
    is_draft = models.BooleanField(default=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reviews_answer"
