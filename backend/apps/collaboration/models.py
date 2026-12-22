"""Migration models for tasks, calendar events, inbox threads, and notifications."""

from __future__ import annotations

import uuid

from django.db import models


class Task(models.Model):
    """Scoped operational task assigned within an organization."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    creator_membership_id = models.UUIDField()
    assignee_membership_id = models.UUIDField()
    team_id = models.UUIDField(null=True, blank=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    priority = models.CharField(max_length=16, default="medium")
    status = models.CharField(max_length=16, default="open")
    due_date = models.DateField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_task"


class CalendarEvent(models.Model):
    """Organization- or participant-scoped calendar event."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    creator_membership_id = models.UUIDField()
    team_id = models.UUIDField(null=True, blank=True)
    title = models.CharField(max_length=200)
    event_kind = models.CharField(max_length=32, default="meeting")
    visibility = models.CharField(max_length=24, default="participants")
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    timezone = models.CharField(max_length=64, default="UTC")
    location = models.CharField(max_length=200, blank=True, default="")
    description = models.TextField(blank=True, default="")
    status = models.CharField(max_length=16, default="scheduled")
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_calendar_event"


class EventParticipant(models.Model):
    """Explicit participant membership and RSVP status for a calendar event."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    event_id = models.UUIDField()
    membership_id = models.UUIDField()
    rsvp_status = models.CharField(max_length=16, default="invited")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_event_participant"


class InboxThread(models.Model):
    """Scoped internal messaging thread."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    creator_membership_id = models.UUIDField()
    subject = models.CharField(max_length=240)
    last_message_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collab_inbox_thread"


class InboxRecipient(models.Model):
    """Per-actor receipt state on an inbox thread (read_at is strictly actor-specific)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    thread_id = models.UUIDField()
    membership_id = models.UUIDField()
    read_at = models.DateTimeField(null=True, blank=True)
    archived = models.BooleanField(default=False)
    starred = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_inbox_recipient"


class InboxMessage(models.Model):
    """Individual message inside a scoped inbox thread."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    thread_id = models.UUIDField()
    sender_membership_id = models.UUIDField()
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collab_inbox_message"


class NotificationPreference(models.Model):
    """Per-membership notification channel & digest preference."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    membership_id = models.UUIDField()
    frequency = models.CharField(max_length=16, default="immediate")
    email_leave = models.BooleanField(default=True)
    email_attendance = models.BooleanField(default=True)
    email_documents = models.BooleanField(default=False)
    email_messages = models.BooleanField(default=True)
    in_app_enabled = models.BooleanField(default=True)
    push_consent = models.BooleanField(default=False)
    version = models.IntegerField(default=1)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_notification_preference"


class Notification(models.Model):
    """Scoped user notification carrying minimal safe metadata + deep link."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    recipient_membership_id = models.UUIDField()
    category = models.CharField(max_length=32, default="requests")
    title = models.CharField(max_length=200)
    summary = models.CharField(max_length=280)
    action_href = models.CharField(max_length=255, default="/notifications")
    read_at = models.DateTimeField(null=True, blank=True)
    logical_event_id = models.CharField(max_length=160)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "collab_notification"


class DeliveryAttempt(models.Model):
    """Durable email delivery tracking and jittered retry state."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    org = models.ForeignKey("tenancy.Organization", on_delete=models.CASCADE, db_column="org_id")
    notification_id = models.UUIDField()
    channel = models.CharField(max_length=24, default="email")
    recipient_email = models.EmailField(max_length=320)
    status = models.CharField(max_length=24, default="pending")
    attempt_count = models.IntegerField(default=0)
    last_error = models.TextField(blank=True, default="")
    next_retry_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "collab_delivery_attempt"
