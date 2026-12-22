"""Strict Pydantic schemas for performance reviews (cycles, assignments, answers, publication)."""

from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictReviewModel(BaseModel):
    """Base schema rejecting unknown fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreateReviewCycleRequest(StrictReviewModel):
    """Create a review cycle."""

    name: str = Field(min_length=2, max_length=160)
    period_kind: Literal["monthly", "quarterly", "annual"] = "quarterly"
    period_label: str = Field(min_length=2, max_length=40)
    starts_on: date
    ends_on: date
    activate_immediately: bool = False


class TransitionReviewCycleRequest(StrictReviewModel):
    """Activate or close a review cycle."""

    action: Literal["activate", "close"]


class CreateReviewAssignmentRequest(StrictReviewModel):
    """Assign a reviewer to an employee within a cycle."""

    cycle_id: uuid.UUID
    subject_employee_id: uuid.UUID
    reviewer_membership_id: uuid.UUID
    reviewer_stage: Literal["lead", "manager", "hr", "peer"] = "lead"
    due_on: date | None = None


class ReviewScoresInput(StrictReviewModel):
    """Structured competency ratings (1-5 scale)."""

    teamwork: Decimal = Field(ge=Decimal("1"), le=Decimal("5"))
    quality: Decimal = Field(ge=Decimal("1"), le=Decimal("5"))
    problem_solving: Decimal = Field(ge=Decimal("1"), le=Decimal("5"))
    time_management: Decimal = Field(ge=Decimal("1"), le=Decimal("5"))


class UpsertReviewAnswerRequest(StrictReviewModel):
    """Save draft or submit final reviewer answers."""

    assignment_id: uuid.UUID
    scores: ReviewScoresInput
    shared_comment: str = Field(default="", max_length=3000)
    private_comment: str = Field(default="", max_length=3000)
    is_draft: bool = True


class PublishReviewRequest(StrictReviewModel):
    """Publish a completed review record selectively exposing public summary."""

    public_summary: str = Field(default="", max_length=3000)
    private_calibration_note: str = Field(default="", max_length=3000)
    rating_label: str = Field(default="", max_length=64)
    overall_score: Decimal | None = Field(default=None, ge=Decimal("0"), le=Decimal("100"))
