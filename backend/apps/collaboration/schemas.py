"""Strict Pydantic v2 schemas for Tasks, Calendar, Inbox, and Notifications."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    """Base schema rejecting extra unknown fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreateTaskRequest(StrictModel):
    """Create a scoped operational task."""

    assignee_membership_id: uuid.UUID | None = None
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=1000)
    priority: Literal["low", "medium", "high", "urgent"] = "medium"
    due_date: date | None = None


class UpdateTaskRequest(StrictModel):
    """Update task status or metadata with optimistic locking."""

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=1000)
    priority: Literal["low", "medium", "high", "urgent"] | None = None
    status: Literal["open", "in_progress", "completed", "cancelled"] | None = None
    due_date: date | None = None


class CreateCalendarEventRequest(StrictModel):
    """Create a scoped calendar event with explicit participant IDs."""

    title: str = Field(min_length=2, max_length=200)
    event_kind: str = Field(default="meeting", max_length=32)
    visibility: Literal["participants", "team", "org"] = "participants"
    team_id: uuid.UUID | None = None
    starts_at: datetime
    ends_at: datetime
    timezone: str = Field(default="UTC", max_length=64)
    location: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=1000)
    participant_membership_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)


class RsvpCalendarEventRequest(StrictModel):
    """Participant RSVP update."""

    rsvp_status: Literal["accepted", "declined", "tentative"]


class CreateInboxThreadRequest(StrictModel):
    """Start an internal thread with explicit recipients."""

    subject: str = Field(min_length=1, max_length=240)
    body: str = Field(min_length=1, max_length=4000)
    recipient_membership_ids: list[uuid.UUID] = Field(min_length=1, max_length=25)


class ReplyInboxThreadRequest(StrictModel):
    """Reply to an existing scoped inbox thread."""

    body: str = Field(min_length=1, max_length=4000)


class UpdateNotificationPreferenceRequest(StrictModel):
    """Update per-actor notification delivery preferences."""

    frequency: Literal["immediate", "daily", "weekly"] | None = None
    email_leave: bool | None = None
    email_attendance: bool | None = None
    email_documents: bool | None = None
    email_messages: bool | None = None
    in_app_enabled: bool | None = None
    push_consent: bool | None = None
