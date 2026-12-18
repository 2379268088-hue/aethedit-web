from __future__ import annotations

import logging
import os
import secrets
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class Settings:
    data_dir: Path
    static_dir: Path
    admin_password: str
    admin_password_hash: str
    dev_default_password: str
    password_configured: bool
    session_secret: str
    cors_origins: list[str] = field(default_factory=list)
    max_image_bytes: int = 20 * 1024 * 1024
    max_text_bytes: int = 2 * 1024 * 1024
    cookie_secure: str = "auto"
    code_agent_endpoint: str = ""
    code_agent_token: str = ""
    session_ttl_seconds: int = 7 * 86400
    login_rate_limit_max: int = 10
    login_rate_limit_window_seconds: int = 900


_cached_settings: Settings | None = None


def _load_or_create_secret(data_dir: Path) -> str:
    secret_path = data_dir / ".session_secret"
    data_dir.mkdir(parents=True, exist_ok=True)
    try:
        descriptor = os.open(secret_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        value = secret_path.read_text(encoding="ascii").strip()
        if len(value) != 64:
            raise RuntimeError("Invalid persisted session secret")
        try:
            bytes.fromhex(value)
        except ValueError as exc:
            raise RuntimeError("Invalid persisted session secret") from exc
        return value
    else:
        value = secrets.token_hex(32)
        with os.fdopen(descriptor, "w", encoding="ascii") as stream:
            stream.write(value)
            stream.flush()
            os.fsync(stream.fileno())
        try:
            os.chmod(secret_path, 0o600)
        except OSError:
            logger.warning("Unable to restrict permissions on session secret file")
        return value


def get_settings() -> Settings:
    global _cached_settings
    if _cached_settings is not None:
        return _cached_settings

    data_dir = Path(os.getenv("AETH_DATA_DIR", "./data")).expanduser()
    admin_password = os.getenv("AETH_ADMIN_PASSWORD", "")
    admin_password_hash = os.getenv("AETH_ADMIN_PASSWORD_HASH", "")
    configured = bool(admin_password or admin_password_hash)
    if not configured:
        logger.warning("No admin password configured; using the development-only default password")

    session_secret = os.getenv("AETH_SESSION_SECRET", "").strip()
    if not session_secret:
        session_secret = _load_or_create_secret(data_dir)

    secure = os.getenv("AETH_COOKIE_SECURE", "auto").strip().lower()
    if secure not in {"auto", "true", "false"}:
        raise ValueError("AETH_COOKIE_SECURE must be auto, true, or false")

    def positive_mb(name: str, default: int) -> int:
        try:
            value = int(os.getenv(name, str(default)))
        except ValueError as exc:
            raise ValueError(f"{name} must be a positive integer") from exc
        if value <= 0:
            raise ValueError(f"{name} must be a positive integer")
        return value * 1024 * 1024

    _cached_settings = Settings(
        data_dir=data_dir,
        static_dir=Path(os.getenv("AETH_STATIC_DIR", "../frontend/dist")).expanduser(),
        admin_password=admin_password,
        admin_password_hash=admin_password_hash,
        dev_default_password="aethedit-winter",
        password_configured=configured,
        session_secret=session_secret,
        cors_origins=[
            origin.strip()
            for origin in os.getenv(
                "AETH_CORS_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173",
            ).split(",")
            if origin.strip()
        ],
        max_image_bytes=positive_mb("AETH_MAX_IMAGE_MB", 20),
        max_text_bytes=positive_mb("AETH_MAX_TEXT_MB", 2),
        cookie_secure=secure,
        code_agent_endpoint=os.getenv("AETH_CODE_AGENT_ENDPOINT", ""),
        code_agent_token=os.getenv("AETH_CODE_AGENT_TOKEN", ""),
    )
    return _cached_settings


def reset_settings() -> None:
    global _cached_settings
    _cached_settings = None
