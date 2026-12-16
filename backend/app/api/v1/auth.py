from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from app.api.deps import CurrentContext, DbSession
from app.core.config import get_settings
from app.core.cookies import (
    REFRESH_COOKIE_NAME,
    clear_refresh_cookie,
    set_refresh_cookie,
)
from app.core.errors import ForbiddenError, UnauthorizedError
from app.schemas.auth import (
    AcceptInvitationRequest,
    ChangePasswordRequest,
    CurrentUser,
    LoginRequest,
    SetupRequest,
    SetupStatusResponse,
    TokenResponse,
)
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_info(request: Request) -> tuple[str | None, str | None]:
    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client else None
    return user_agent, ip_address


def _ensure_trusted_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin and origin not in get_settings().cors_origins_list:
        raise ForbiddenError("csrf_origin_mismatch", "Request origin is not allowed")


@router.get(
    "/setup-status",
    response_model=SetupStatusResponse,
    summary="Check whether initial setup is required",
)
def setup_status(session: DbSession) -> SetupStatusResponse:
    return SetupStatusResponse(requires_setup=auth_service.setup_status(session))


@router.post(
    "/setup",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create the first organization and administrator",
)
def setup(
    payload: SetupRequest,
    request: Request,
    response: Response,
    session: DbSession,
) -> TokenResponse:
    _ensure_trusted_origin(request)
    user_agent, ip_address = _client_info(request)
    result = auth_service.setup_organization(
        session,
        payload,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    set_refresh_cookie(response, result.refresh_token, get_settings())
    return result.response


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate and start a session",
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: DbSession,
) -> TokenResponse:
    _ensure_trusted_origin(request)
    user_agent, ip_address = _client_info(request)
    result = auth_service.login(
        session,
        payload,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    set_refresh_cookie(response, result.refresh_token, get_settings())
    return result.response


@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Issue a new access token using the refresh cookie",
)
def refresh(request: Request, session: DbSession) -> TokenResponse:
    _ensure_trusted_origin(request)
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        raise UnauthorizedError("refresh_required", "Refresh cookie is missing")
    return auth_service.refresh(session, raw_refresh)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke the current session",
)
def logout(request: Request, session: DbSession) -> Response:
    _ensure_trusted_origin(request)
    auth_service.logout(session, request.cookies.get(REFRESH_COOKIE_NAME))
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(response, get_settings())
    return response


@router.get(
    "/me",
    response_model=CurrentUser,
    summary="Return the authenticated user",
)
def me(context: CurrentContext) -> CurrentUser:
    return auth_service.build_current_user(
        context.user,
        context.membership,
        context.organization,
    )


@router.post(
    "/change-password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Change the current user's password and revoke other sessions",
)
def change_password(
    payload: ChangePasswordRequest,
    context: CurrentContext,
    session: DbSession,
) -> Response:
    auth_service.change_password(session, context.user, context.session_id, payload)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/accept-invitation",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Accept an invitation and start a session",
)
def accept_invitation(
    payload: AcceptInvitationRequest,
    request: Request,
    response: Response,
    session: DbSession,
) -> TokenResponse:
    _ensure_trusted_origin(request)
    user_agent, ip_address = _client_info(request)
    result = auth_service.accept_invitation(
        session,
        payload,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    set_refresh_cookie(response, result.refresh_token, get_settings())
    return result.response
