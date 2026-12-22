"""Strict Pydantic schemas for identity and session endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StrictSchema(BaseModel):
    """Reject unknown command fields per API contract."""

    model_config = ConfigDict(extra="forbid")


class LoginRequest(StrictSchema):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)
    org_id: uuid.UUID | None = None


class SwitchOrgRequest(StrictSchema):
    org_id: uuid.UUID


class PasswordResetRequestPayload(StrictSchema):
    email: EmailStr


class PasswordResetConfirmPayload(StrictSchema):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


class InvitationAcceptPayload(StrictSchema):
    token: str = Field(min_length=16, max_length=256)
    full_name: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=10, max_length=256)


class MfaEnablePayload(StrictSchema):
    secret: str = Field(min_length=16, max_length=128)
    code: str = Field(min_length=6, max_length=12)


class StepUpPayload(StrictSchema):
    code: str = Field(min_length=6, max_length=12)


class MembershipSummaryDTO(BaseModel):
    membership_id: uuid.UUID
    org_id: uuid.UUID
    org_slug: str
    org_name: str
    status: str
    is_org_admin: bool


class UserSummaryDTO(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    mfa_enabled: bool


class SessionInfoDTO(BaseModel):
    id: uuid.UUID
    active_org_id: uuid.UUID | None
    expires_at: datetime
    last_seen_at: datetime
    created_at: datetime
    is_current: bool
