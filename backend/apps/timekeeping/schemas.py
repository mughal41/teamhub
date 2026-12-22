"""Strict Pydantic v2 DTO schemas for TeamHub Timekeeping (shifts, punches, leave)."""

from __future__ import annotations

import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    """Base schema rejecting extra unknown fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreateShiftRequest(StrictModel):
    """Create or version a shift policy with explicit IANA timezone."""

    code: str = Field(min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    name: str = Field(min_length=2, max_length=120)
    timezone: str = Field(default="UTC", min_length=1, max_length=64)
    start_time: time
    end_time: time
    crosses_midnight: bool = False
    punch_pattern: Literal["two_punch", "four_punch"] = "two_punch"
    grace_minutes: int = Field(default=10, ge=0, le=180)
    break_minutes: int = Field(default=0, ge=0, le=240)


class AssignShiftRequest(StrictModel):
    """Assign a versioned shift to an employee with effective dates."""

    employee_id: uuid.UUID
    shift_version_id: uuid.UUID
    effective_from: date
    effective_to: date | None = None


class CreateHolidayRequest(StrictModel):
    """Add an organization holiday calendar entry."""

    holiday_date: date
    name: str = Field(min_length=2, max_length=160)
    holiday_kind: Literal["public", "company", "optional"] = "public"
    location_code: str = Field(default="", max_length=64)
    is_paid: bool = True


class RecordPunchRequest(StrictModel):
    """Record a durable clock-in, break, or clock-out punch event."""

    employee_id: uuid.UUID | None = None
    shift_id: uuid.UUID | None = None
    kind: Literal["check_in", "break_start", "break_end", "check_out"]
    recorded_at: datetime | None = None
    note: str = Field(default="", max_length=255)


class SubmitCorrectionRequest(StrictModel):
    """Submit an attendance correction request for team/HR review."""

    attendance_day_id: uuid.UUID | None = None
    work_date: date | None = None
    requested_check_in_at: datetime | None = None
    requested_check_out_at: datetime | None = None
    reason: str = Field(min_length=3, max_length=500)


class CorrectionDecisionRequest(StrictModel):
    """Team Lead or HR decision on an attendance correction."""

    stage: Literal["lead", "hr"] | None = None
    decision: Literal["approve", "reject"]
    note: str = Field(default="", max_length=500)


class CreateLeavePolicyRequest(StrictModel):
    """Create a versioned leave policy."""

    leave_type: Literal["annual", "sick", "personal", "unpaid"]
    name: str = Field(min_length=2, max_length=120)
    annual_allowance_days: Decimal = Field(ge=Decimal("0"), le=Decimal("365"))
    allow_half_day: bool = True
    requires_hr_final: bool = False


class AccrueLeaveRequest(StrictModel):
    """Accrue leave days into an employee's ledger idempotently."""

    employee_id: uuid.UUID
    leave_type: Literal["annual", "sick", "personal", "unpaid"]
    days: Decimal = Field(gt=Decimal("0"), le=Decimal("365"))
    source_id: str = Field(min_length=3, max_length=120)
    note: str = Field(default="Scheduled accrual", max_length=255)


class CreateLeaveRequest(StrictModel):
    """Submit a leave request reserving available working days."""

    employee_id: uuid.UUID | None = None
    leave_type: Literal["annual", "sick", "personal", "unpaid"]
    start_date: date
    end_date: date
    portion: Literal["full_day", "half_day_am", "half_day_pm"] = "full_day"
    reason: str = Field(min_length=2, max_length=500)


class LeaveDecisionRequest(StrictModel):
    """Approve, reject, or cancel a leave request."""

    decision: Literal["approve", "reject", "cancel"]
    note: str = Field(default="", max_length=500)
