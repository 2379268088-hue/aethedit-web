from __future__ import annotations

import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import get_settings
from .database import init_db
from .routers import auth, code_notes, photos, projects, reminders, settings as site_settings, uploads
from .schemas import APIException


# Slim images may lack /etc/mime.types. FileResponse uses strict lookups,
# so also fill missing strict entries without overriding existing mappings.
for _extension, _media_type in {
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
}.items():
    mimetypes.add_type(_media_type, _extension, strict=False)
    if _extension not in mimetypes.types_map:
        mimetypes.add_type(_media_type, _extension, strict=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


def _error(code: str, message: str, details=None, status_code: int = 400, headers=None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "details": details}},
        headers=headers,
    )


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="冬湖 · Aeth-kiritsugu", version="1.0.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Agent-Token"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.update({
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
            "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        })
        return response

    @app.exception_handler(APIException)
    async def api_exception_handler(request: Request, exc: APIException):
        return _error(exc.code, exc.message, exc.details, exc.status_code, exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException):
        code = "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR"
        return _error(code, str(exc.detail), None, exc.status_code, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        return _error("VALIDATION_ERROR", "Request validation failed", exc.errors(), 422)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        return _error("INTERNAL_ERROR", "An unexpected error occurred", None, 500)

    @app.get("/api/health")
    def health():
        return {"status": "ok", "version": "1.0.0", "codeAgentConnected": bool(get_settings().code_agent_endpoint)}

    for route in (auth.router, uploads.router, projects.router, code_notes.router, photos.router, reminders.router, site_settings.router):
        app.include_router(route)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_or_not_found(full_path: str, request: Request):
        if full_path == "api" or full_path.startswith("api/"):
            return _error("NOT_FOUND", "The requested endpoint was not found", None, 404)
        if full_path == "uploads" or full_path.startswith("uploads/"):
            return _error("NOT_FOUND", "The requested file was not found", None, 404)
        if request.method != "GET":
            return _error("NOT_FOUND", "The requested endpoint was not found", None, 404)
        root = Path(get_settings().static_dir).resolve()
        index = root / "index.html"
        if not index.is_file():
            return _error("NOT_FOUND", "The requested page was not found", None, 404)
        candidate = (root / full_path).resolve()
        if candidate != root and candidate.is_relative_to(root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)

    return app


app = create_app()
