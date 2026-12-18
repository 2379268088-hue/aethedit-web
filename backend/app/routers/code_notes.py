from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

from fastapi import APIRouter, Request

from ..config import get_settings
from ..schemas import (
    APIException,
    CodeAgentIngestRequest,
    CodeAgentTriggerRequest,
    CodeNoteCreate,
    CodeNoteListResponse,
    CodeNoteOut,
    CodeNoteUpdate,
)
from ..security import require_admin, require_admin_or_agent_token
from . import create_item, delete_item, get_item, list_items, update_item

router = APIRouter()
TABLE = "code_notes"
JSON_FIELDS = {"tags"}
BOOL_FIELDS = {"featured"}


@router.get("/api/code-notes", response_model=CodeNoteListResponse)
def code_notes(tag: str | None = None, language: str | None = None, page: int = 1, pageSize: int = 50):
    clauses, params = [], []
    if tag:
        clauses.append("EXISTS (SELECT 1 FROM json_each(code_notes.tags) WHERE value = ?)")
        params.append(tag)
    if language:
        clauses.append("language = ?")
        params.append(language)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    items, pagination = list_items(TABLE, page, pageSize, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, where=where, params=tuple(params))
    return {"items": items, "pagination": pagination}


@router.get("/api/code-notes/{note_id}", response_model=CodeNoteOut)
def code_note(note_id: str):
    return get_item(TABLE, note_id, JSON_FIELDS, BOOL_FIELDS)


@router.post("/api/code-notes", response_model=CodeNoteOut, status_code=201)
def create_code_note(payload: CodeNoteCreate, request: Request):
    require_admin(request)
    return create_item(TABLE, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, slug=True)


@router.patch("/api/code-notes/{note_id}", response_model=CodeNoteOut)
def patch_code_note(note_id: str, payload: CodeNoteUpdate, request: Request):
    require_admin(request)
    return update_item(TABLE, note_id, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, slug=True)


@router.delete("/api/code-notes/{note_id}")
def remove_code_note(note_id: str, request: Request):
    require_admin(request)
    delete_item(TABLE, note_id)
    return {"ok": True, "id": note_id}


@router.get("/api/code-agent/status")
def code_agent_status():
    connected = bool(get_settings().code_agent_endpoint)
    return {
        "connected": connected,
        "mode": "configured" if connected else "placeholder",
        "webhook_endpoint": "/api/code-agent/ingest",
        "spec_version": "v1",
    }


@router.post("/api/code-agent/ingest", response_model=CodeNoteOut, status_code=201)
def code_agent_ingest(payload: CodeAgentIngestRequest, request: Request):
    require_admin_or_agent_token(request)
    note = CodeNoteCreate(
        title=payload.title,
        summary=payload.content,
        file_path=payload.file_path,
        language=payload.language,
        analysis_md=payload.content,
        source_type="agent",
    )
    return create_item(TABLE, note, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, slug=True, forced={"source_type": "agent"})


@router.post("/api/code-agent/trigger")
def code_agent_trigger(payload: CodeAgentTriggerRequest, request: Request):
    require_admin(request)
    endpoint = get_settings().code_agent_endpoint
    if not endpoint:
        raise APIException(501, "AGENT_NOT_CONFIGURED", "代码解析 Agent 尚未接入，配置 AETH_CODE_AGENT_ENDPOINT 后即可自动触发分析。")
    parsed = urlparse(endpoint)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise APIException(501, "AGENT_NOT_CONFIGURED", "Configured code-agent endpoint is not a safe HTTP(S) URL")
    try:
        addresses = {ipaddress.ip_address(item[4][0]) for item in socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))}
        if any(address.is_loopback or address.is_private or address.is_link_local or address.is_reserved or address.is_unspecified for address in addresses):
            raise APIException(501, "AGENT_NOT_CONFIGURED", "Code-agent endpoint resolves to a restricted network")
    except socket.gaierror as exc:
        raise APIException(501, "AGENT_NOT_CONFIGURED", "Code-agent endpoint could not be safely resolved") from exc
    return {"ok": True, "configured": True, "triggered": False, "message": "Agent trigger integration is not available in this deployment."}
