"""Strict Pydantic schemas for tenancy roles, grants, and org configuration."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator

ScopeLiteral = Literal["self", "assigned_juniors", "team", "org"]
ModuleKeyLiteral = Literal[
    "people",
    "attendance",
    "leave",
    "performance",
    "recruitment",
    "compensation",
    "reports",
    "billing",
]


class StrictTenancySchema(BaseModel):
    """Reject extra fields on tenancy commands."""

    model_config = ConfigDict(extra="forbid")


class CreateCustomRoleRequest(StrictTenancySchema):
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9_-]+$")
    name: str = Field(min_length=2, max_length=120)
    parent_template_id: uuid.UUID | None = None
    capabilities: dict[str, ScopeLiteral] = Field(default_factory=dict)
    delegation_ceiling: dict[str, ScopeLiteral] = Field(default_factory=dict)


class AssignGrantRequest(StrictTenancySchema):
    membership_id: uuid.UUID
    role_version_id: uuid.UUID | None = None
    capability: str | None = Field(default=None, min_length=3, max_length=100)
    scope: ScopeLiteral | None = None
    effective_from: date | None = None
    effective_to: date | None = None


class RevokeGrantRequest(StrictTenancySchema):
    kind: Literal["role", "capability"]


class OrgConfigSettingsPayload(StrictTenancySchema):
    display_name: str = Field(min_length=2, max_length=120)
    timezone: str = Field(min_length=1, max_length=64)
    attendance_punch_mode: Literal["two_punch", "four_punch"] = "two_punch"
    brand_primary_color: str = Field(default="#0E4D41", pattern=r"^#[0-9A-Fa-f]{6}$")
    brand_accent_color: str = Field(default="#35BFA3", pattern=r"^#[0-9A-Fa-f]{6}$")
    enabled_modules: list[ModuleKeyLiteral] = Field(
        default_factory=lambda: ["people", "attendance", "leave"]
    )

    @field_validator("timezone")
    @classmethod
    def validate_iana_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("Must be a valid IANA timezone.") from exc
        return value


class CreateConfigRevisionRequest(StrictTenancySchema):
    settings_payload: OrgConfigSettingsPayload
    effective_date: date | None = None


class UpdateConfigRevisionRequest(StrictTenancySchema):
    settings_payload: OrgConfigSettingsPayload
    effective_date: date | None = None


class PublishConfigRevisionRequest(StrictTenancySchema):
    effective_date: date
