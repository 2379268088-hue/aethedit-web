from __future__ import annotations

from fastapi import APIRouter, Request, Response

from ..config import get_settings
from ..schemas import APIException, AuthLoginRequest, AuthStatusResponse
from ..security import (
    COOKIE_NAME,
    check_login_rate_limit,
    clear_failed_logins,
    create_session_token,
    get_client_ip,
    is_authenticated,
    is_secure_request,
    record_failed_login,
    verify_admin_password,
)

router = APIRouter()


@router.get("/api/auth/me", response_model=AuthStatusResponse)
def auth_me(request: Request) -> AuthStatusResponse:
    return AuthStatusResponse(
        authenticated=is_authenticated(request),
        password_configured=get_settings().password_configured,
    )


@router.post("/api/auth/login", response_model=AuthStatusResponse)
def auth_login(payload: AuthLoginRequest, request: Request, response: Response) -> AuthStatusResponse:
    settings = get_settings()
    ip = get_client_ip(request)
    if not check_login_rate_limit(ip, settings):
        raise APIException(429, "RATE_LIMITED", "Too many login attempts")
    if not verify_admin_password(payload.password, settings):
        record_failed_login(ip, settings)
        raise APIException(401, "INVALID_CREDENTIALS", "用户名或密码不正确")
    clear_failed_logins(ip, settings)
    response.set_cookie(
        COOKIE_NAME,
        create_session_token(settings),
        httponly=True,
        secure=is_secure_request(request, settings),
        samesite="lax",
        max_age=settings.session_ttl_seconds,
        path="/",
    )
    return AuthStatusResponse(authenticated=True, password_configured=settings.password_configured)


@router.post("/api/auth/logout")
def auth_logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, samesite="lax")
    return {"ok": True}
