"""Migration models for platform rate limiting, audit, jobs, outbox, and idempotency."""

from __future__ import annotations

import uuid

from django.db import models


class RateLimitBucket(models.Model):
    """Fixed/sliding-window rate-limit counter stored in PostgreSQL."""

    bucket_key = models.CharField(max_length=200, primary_key=True)
    window_started_at = models.DateTimeField()
    hit_count = models.IntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "platform_rate_limit_bucket"


class AuditEvent(models.Model):
    """Append-only tenant-scoped audit log."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_id = models.UUIDField()
    classification = models.CharField(max_length=24)
    actor_user_id = models.UUIDField(null=True, blank=True)
    actor_membership_id = models.UUIDField(null=True, blank=True)
    effective_capability = models.CharField(max_length=100)
    action = models.CharField(max_length=100)
    resource_type = models.CharField(max_length=64)
    resource_id = models.CharField(max_length=128)
    correlation_id = models.CharField(max_length=64, blank=True, default="")
    safe_changes = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "platform_audit_event"
        indexes = [
            models.Index(fields=["org_id", "created_at"], name="idx_audit_org_created"),
        ]


class IdempotencyRecord(models.Model):
    """Transactional idempotency reservation keyed by tenant, actor, command, and key."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_id = models.UUIDField()
    actor_membership_id = models.UUIDField()
    command_name = models.CharField(max_length=100)
    idempotency_key = models.CharField(max_length=128)
    request_hash = models.CharField(max_length=64)
    status = models.CharField(max_length=24, default="in_progress")
    response_status = models.IntegerField(null=True, blank=True)
    response_body = models.JSONField(null=True, blank=True)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "platform_idempotency_record"


class JobDispatchIndex(models.Model):
    """Minimal opaque dispatch index mapping job IDs to tenant IDs and lease windows."""

    job_id = models.UUIDField(primary_key=True)
    org_id = models.UUIDField()
    status = models.CharField(max_length=24, default="queued")
    run_after = models.DateTimeField()
    lease_expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "platform_job_dispatch"
        indexes = [
            models.Index(fields=["status", "run_after"], name="idx_job_dispatch_status_run"),
        ]


class Job(models.Model):
    """Tenant-scoped durable background job with lease fencing and bounded retries."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_id = models.UUIDField()
    job_type = models.CharField(max_length=80)
    status = models.CharField(max_length=24, default="queued")
    payload = models.JSONField(default=dict)
    progress = models.IntegerField(default=0)
    result_url = models.CharField(max_length=512, blank=True, default="")
    error_code = models.CharField(max_length=64, blank=True, default="")
    attempt_count = models.IntegerField(default=0)
    max_attempts = models.IntegerField(default=3)
    lease_owner = models.CharField(max_length=128, blank=True, default="")
    lease_token = models.UUIDField(null=True, blank=True)
    lease_expires_at = models.DateTimeField(null=True, blank=True)
    run_after = models.DateTimeField()
    requested_by_membership_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "platform_job"


class OutboxEvent(models.Model):
    """Transactional outbox record with unique logical event ID per tenant."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org_id = models.UUIDField()
    logical_event_id = models.CharField(max_length=128)
    event_type = models.CharField(max_length=100)
    payload = models.JSONField(default=dict)
    status = models.CharField(max_length=24, default="pending")
    attempt_count = models.IntegerField(default=0)
    dispatched_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "platform_outbox_event"


class TenantCacheEpoch(models.Model):
    """Per-organization cache revision epochs bumped atomically inside write transactions."""

    org_id = models.UUIDField(primary_key=True)
    auth_epoch = models.BigIntegerField(default=1)
    people_epoch = models.BigIntegerField(default=1)
    time_epoch = models.BigIntegerField(default=1)
    collab_epoch = models.BigIntegerField(default=1)
    hiring_epoch = models.BigIntegerField(default=1)
    reviews_epoch = models.BigIntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "platform_tenant_epoch"

