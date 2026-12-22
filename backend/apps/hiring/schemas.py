"""Strict Pydantic schemas for hiring (job openings, applications, interviews, conversion)."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StrictHiringModel(BaseModel):
    """Base schema rejecting unknown fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreateJobOpeningRequest(StrictHiringModel):
    """Create a job opening in draft or open state."""

    code: str = Field(min_length=2, max_length=40)
    title: str = Field(min_length=2, max_length=160)
    department_id: uuid.UUID | None = None
    department_name: str = Field(default="", max_length=120)
    team_id: uuid.UUID | None = None
    work_model: Literal["onsite", "hybrid", "remote"] = "hybrid"
    employment_type: Literal["full_time", "part_time", "contract", "intern"] = "full_time"
    location: str = Field(default="", max_length=120)
    headcount: int = Field(default=1, ge=1, le=500)
    salary_min: Decimal | None = Field(default=None, ge=0)
    salary_max: Decimal | None = Field(default=None, ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    description: str = Field(default="", max_length=5000)
    open_immediately: bool = False


class UpdateJobOpeningRequest(StrictHiringModel):
    """Mutable updates to non-closed job openings."""

    title: str | None = Field(default=None, min_length=2, max_length=160)
    department_id: uuid.UUID | None = None
    department_name: str | None = Field(default=None, max_length=120)
    team_id: uuid.UUID | None = None
    work_model: Literal["onsite", "hybrid", "remote"] | None = None
    employment_type: Literal["full_time", "part_time", "contract", "intern"] | None = None
    location: str | None = Field(default=None, max_length=120)
    headcount: int | None = Field(default=None, ge=1, le=500)
    salary_min: Decimal | None = Field(default=None, ge=0)
    salary_max: Decimal | None = Field(default=None, ge=0)
    description: str | None = Field(default=None, max_length=5000)


class TransitionJobOpeningRequest(StrictHiringModel):
    """Explicit lifecycle transition for a job opening."""

    action: Literal["open", "pause", "close", "reopen"]
    reason: str = Field(default="", max_length=400)


class CreateCandidateApplicationRequest(StrictHiringModel):
    """Create or link an external candidate and open an application."""

    job_opening_id: uuid.UUID
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    phone: str = Field(default="", max_length=40)
    location: str = Field(default="", max_length=120)
    source: str = Field(default="Direct", max_length=64)
    resume_file_id: uuid.UUID | None = None
    notes: str = Field(default="", max_length=2000)


class MoveStageRequest(StrictHiringModel):
    """Advance or decide an application stage with append-only history."""

    to_stage: Literal[
        "applied", "screening", "interview", "offer", "hired", "rejected", "withdrawn"
    ]
    reason: str = Field(default="", max_length=500)
    offered_salary: Decimal | None = Field(default=None, ge=0)
    offered_currency: str | None = Field(default=None, min_length=3, max_length=3)
    offer_job_title: str | None = Field(default=None, max_length=160)
    offer_department_id: uuid.UUID | None = None
    offer_team_id: uuid.UUID | None = None
    offer_work_model: Literal["onsite", "hybrid", "remote"] | None = None
    offer_employment_type: Literal["full_time", "part_time", "contract", "intern"] | None = None


class InterviewParticipantInput(StrictHiringModel):
    """Explicit participant on an interview."""

    membership_id: uuid.UUID
    role: Literal["interviewer", "lead_interviewer", "observer"] = "interviewer"


class CreateInterviewRequest(StrictHiringModel):
    """Schedule a scoped interview for an application."""

    application_id: uuid.UUID
    title: str = Field(min_length=2, max_length=200)
    interview_kind: Literal["screen", "technical", "panel", "final"] = "screen"
    starts_at: datetime
    ends_at: datetime
    timezone: str = Field(default="UTC", min_length=2, max_length=64)
    location: str = Field(default="", max_length=200)
    meeting_link: str = Field(default="", max_length=255)
    notes: str = Field(default="", max_length=1500)
    participants: list[InterviewParticipantInput] = Field(default_factory=list, max_length=20)


class UpdateInterviewRequest(StrictHiringModel):
    """Reschedule or cancel a scheduled interview."""

    title: str | None = Field(default=None, min_length=2, max_length=200)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    location: str | None = Field(default=None, max_length=200)
    meeting_link: str | None = Field(default=None, max_length=255)
    status: Literal["scheduled", "completed", "cancelled"] | None = None
    notes: str | None = Field(default=None, max_length=1500)
    participants: list[InterviewParticipantInput] | None = Field(default=None, max_length=20)


class InterviewFeedbackRequest(StrictHiringModel):
    """Participant RSVP response and/or interview feedback."""

    response_status: Literal["pending", "accepted", "declined"] | None = None
    feedback: str | None = Field(default=None, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)


class ConvertCandidateRequest(StrictHiringModel):
    """Convert a hired application into an idempotent onboarding draft."""

    mode: Literal["quick_add", "full_setup"] = "quick_add"
    template_version_id: uuid.UUID | None = None
