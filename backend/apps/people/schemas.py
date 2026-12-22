"""Strict Pydantic v2 DTO schemas for TeamHub People, Documents, and Onboarding."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StrictModel(BaseModel):
    """Base schema rejecting unknown command fields."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class UpdateOwnContactRequest(StrictModel):
    """Allowlisted self-service contact update fields (blocks job/status/salary edits)."""

    preferred_name: str | None = Field(default=None, max_length=120)
    personal_email: EmailStr | Literal[""] | None = None
    phone: str | None = Field(default=None, max_length=64)
    alternate_phone: str | None = Field(default=None, max_length=64)
    residential_address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    emergency_contact_name: str | None = Field(default=None, max_length=160)
    emergency_contact_phone: str | None = Field(default=None, max_length=64)
    emergency_contact_relation: str | None = Field(default=None, max_length=80)
    social_linkedin: str | None = Field(default=None, max_length=255)
    social_x: str | None = Field(default=None, max_length=255)
    dob: date | None = None
    gender: Literal["male", "female", "other", "prefer_not_to_say", ""] | None = None


class CreateEmploymentAssignmentRequest(StrictModel):
    """Effective-dated employment and team/manager assignment update by HR."""

    employment_type: Literal["full_time", "part_time", "contract", "intern"] = "full_time"
    job_title: str = Field(min_length=1, max_length=160)
    department_id: uuid.UUID | None = None
    team_id: uuid.UUID | None = None
    manager_membership_id: uuid.UUID | None = None
    work_model: Literal["remote", "hybrid", "onsite"] | None = None
    location: str | None = Field(default=None, max_length=160)
    effective_from: date
    effective_to: date | None = None
    change_reason: str = Field(default="", max_length=500)


class AcknowledgePolicyRequest(StrictModel):
    """Policy acknowledgment command."""

    employee_id: uuid.UUID | None = None
    policy_code: str = Field(min_length=2, max_length=80, pattern=r"^[a-zA-Z0-9._-]+$")
    policy_title: str = Field(min_length=2, max_length=200)
    policy_version: str = Field(min_length=1, max_length=40)


class InitiateUploadRequest(StrictModel):
    """Upload reservation request requiring explicit MIME and byte size bounds."""

    employee_id: uuid.UUID | None = None
    original_filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=3, max_length=120)
    size_bytes: int = Field(gt=0, le=26_214_400)
    title: str = Field(min_length=1, max_length=200)
    category: Literal[
        "contracts", "tax_financial", "certifications", "identity", "policy", "avatar"
    ] = "contracts"
    tag: str = Field(default="", max_length=64)
    visibility: Literal["private", "hr", "finance", "shared"] = "private"
    expires_on: date | None = None
    internal_only: bool = False


class CompleteUploadRequest(StrictModel):
    """Mark upload bytes complete and enqueue scanner verification."""

    sha256_hex: str | None = Field(default=None, min_length=64, max_length=64)
    trigger_scan: bool = True


class ScanCallbackRequest(StrictModel):
    """Internal/webhook scanner verdict callback for quarantined file objects."""

    verdict: Literal["clean", "infected"]
    scanner_engine: str = Field(default="teamhub-clam-adapter", max_length=64)
    signature_name: str = Field(default="", max_length=120)


class OnboardingDraftCreateRequest(StrictModel):
    """Create a validated onboarding draft."""

    mode: Literal["quick_add", "full_setup", "invite", "legacy"] = "quick_add"
    template_version_id: uuid.UUID | None = None
    current_step: int = Field(default=1, ge=1, le=10)
    payload: dict[str, Any] = Field(default_factory=dict)


class OnboardingDraftPatchRequest(StrictModel):
    """Update an existing onboarding draft with optimistic version concurrency."""

    mode: Literal["quick_add", "full_setup", "invite", "legacy"] | None = None
    current_step: int | None = Field(default=None, ge=1, le=10)
    status: Literal["draft", "abandoned"] | None = None
    payload: dict[str, Any] | None = None


class OnboardingDraftSubmitRequest(StrictModel):
    """Submit an onboarding draft to create an employee transactionally."""

    send_invite: bool = False


class ImportRowInput(StrictModel):
    """Single row input for spreadsheet/CSV batch import."""

    row_key: str | None = Field(default=None, max_length=120)
    employee_number: str = Field(default="", max_length=40)
    full_name: str = Field(default="", max_length=160)
    work_email: str = Field(default="", max_length=320)
    job_title: str = Field(default="", max_length=160)
    department_name: str = Field(default="", max_length=120)
    team_name: str = Field(default="", max_length=120)
    work_model: str = Field(default="onsite", max_length=32)
    employment_type: str = Field(default="full_time", max_length=32)
    hire_date: str = Field(default="", max_length=32)
    location: str = Field(default="", max_length=160)


class CreateImportBatchRequest(StrictModel):
    """Stage spreadsheet/CSV rows for validation and dry-run diagnostics."""

    file_name: str = Field(min_length=1, max_length=200)
    template_version_id: uuid.UUID | None = None
    shared_config: dict[str, Any] = Field(default_factory=dict)
    rows: list[ImportRowInput] = Field(min_length=1, max_length=500)


class CommitImportBatchRequest(StrictModel):
    """Commit valid staged rows by stable row keys."""

    row_keys: list[str] | None = Field(default=None, max_length=500)
    skip_invalid: bool = True
