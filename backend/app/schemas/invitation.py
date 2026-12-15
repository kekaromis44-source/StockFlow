from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, field_validator

from app.core.validators import normalize_email
from app.models.enums import Role


class InvitationCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    role: Role = Role.VIEWER

    @field_validator("email")
    @classmethod
    def normalize_email_value(cls, value: EmailStr) -> str:
        return normalize_email(str(value))


class InvitationResponse(BaseModel):
    id: UUID
    email: EmailStr
    role: Role
    expires_at: datetime
    created_at: datetime
    accept_url: str | None = None
