from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.validators import normalize_currency, validate_timezone_name
from app.models import Organization
from app.schemas.organization import OrganizationUpdateRequest


def get_organization(session: Session, organization_id: object) -> Organization:
    organization = session.get(Organization, organization_id)
    if organization is None:
        raise NotFoundError("organization_not_found", "Organization not found")
    return organization


def update_organization(
    session: Session,
    organization: Organization,
    payload: OrganizationUpdateRequest,
) -> Organization:
    if payload.name is not None:
        organization.name = payload.name
    if payload.currency is not None:
        organization.currency = normalize_currency(payload.currency)
    if payload.timezone is not None:
        organization.timezone = validate_timezone_name(payload.timezone)
    session.commit()
    session.refresh(organization)
    return organization
