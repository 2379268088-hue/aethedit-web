from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any

from fastapi import Request

from .config import Settings, get_settings
from .database import get_conn
from .schemas import APIException

COOKIE_NAME = "aeth_session"


def _password(settings: Settings) -> str:
    return settings.admin_password or settings.dev_default_password


def verify_admin_password(candidate: str, settings: Settings) -> bool:
    encoded = settings.admin_password_hash
    if encoded:
        try:
            algorithm, salt_hex, digest_hex = encoded.split("$", 2)
            if algorithm != "scrypt":
                return False
            salt, expected = bytes.fromhex(salt_hex), bytes.fromhex(digest_hex)
            actual = hashlib.scrypt(candidate.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=len(expected))
            return hmac.compare_digest(actual, expected)
        except (ValueError, TypeError):
            return False
    return hmac.compare_digest(candidate.encode("utf-8"), _password(settings).encode("utf-8"))


def _b64encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _b64decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def create_session_token(settings: Settings) -> str:
    now = int(time.time())
    payload = {"sub": "admin", "iat": now, "exp": now + settings.session_ttl_seconds}
    body = _b64encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode())
    signature = hmac.new(settings.session_secret.encode(), body.encode(), hashlib.sha256).digest()
    return f"{body}.{_b64encode(signature)}"


def verify_session_token(token: str, settings: Settings) -> bool:
    try:
        body, signature = token.split(".", 1)
        expected = hmac.new(settings.session_secret.encode(), body.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64decode(signature)):
            return False
        payload: dict[str, Any] = json.loads(_b64decode(body))
        now = int(time.time())
        return (
            payload.get("sub") == "admin"
            and isinstance(payload.get("iat"), int)
            and isinstance(payload.get("exp"), int)
            and payload["iat"] <= now + 60
            and payload["exp"] > now
            and payload["exp"] - payload["iat"] <= settings.session_ttl_seconds
        )
    except (ValueError, TypeError, json.JSONDecodeError, UnicodeDecodeError):
        return False


def is_secure_request(request: Request, settings: Settings) -> bool:
    if settings.cookie_secure == "true":
        return True
    if settings.cookie_secure == "false":
        return False
    forwarded = request.headers.get("x-forwarded-proto", "").split(",", 1)[0].strip().lower()
    return request.url.scheme == "https" or forwarded == "https"


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


def check_login_rate_limit(ip: str, settings: Settings | None = None) -> bool:
    active = settings or get_settings()
    cutoff = int(time.time()) - active.login_rate_limit_window_seconds
    with get_conn(active) as conn:
        conn.execute("DELETE FROM auth_attempts WHERE attempted_at < ?", (cutoff,))
        count = conn.execute(
            "SELECT COUNT(*) FROM auth_attempts WHERE ip = ? AND attempted_at >= ?",
            (ip, cutoff),
        ).fetchone()[0]
    return count < active.login_rate_limit_max


def record_failed_login(ip: str, settings: Settings | None = None) -> None:
    with get_conn(settings) as conn:
        conn.execute("INSERT INTO auth_attempts (ip, attempted_at) VALUES (?, ?)", (ip, int(time.time())))


def clear_failed_logins(ip: str, settings: Settings | None = None) -> None:
    with get_conn(settings) as conn:
        conn.execute("DELETE FROM auth_attempts WHERE ip = ?", (ip,))


def is_authenticated(request: Request) -> bool:
    settings = get_settings()
    return verify_session_token(request.cookies.get(COOKIE_NAME, ""), settings)


def require_admin(request: Request) -> None:
    if not is_authenticated(request):
        raise APIException(401, "UNAUTHORIZED", "Admin authentication is required")


def require_admin_or_agent_token(request: Request) -> str:
    if is_authenticated(request):
        return "admin"
    settings = get_settings()
    supplied = request.headers.get("authorization", "")
    if supplied.lower().startswith("bearer "):
        supplied = supplied[7:].strip()
    expected = settings.code_agent_token
    if expected and hmac.compare_digest(supplied.encode(), expected.encode()):
        return "agent"
    raise APIException(401, "UNAUTHORIZED", "Admin or code-agent authentication is required")
