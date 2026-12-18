from __future__ import annotations

from fastapi import APIRouter, Request

from ..schemas import ReminderCreate, ReminderListResponse, ReminderOut, ReminderUpdate
from ..security import require_admin
from . import create_item, delete_item, list_items, update_item

router = APIRouter()
TABLE = "reminders"
JSON_FIELDS: set[str] = set()
BOOL_FIELDS = {"pinned", "archived"}


@router.get("/api/reminders", response_model=ReminderListResponse)
def reminders(category: str | None = None, includeArchived: bool = False, page: int = 1, pageSize: int = 100):
    clauses, params = [], []
    if category:
        clauses.append("category = ?")
        params.append(category)
    if not includeArchived:
        clauses.append("archived = 0")
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    items, pagination = list_items(TABLE, page, pageSize, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, where=where, params=tuple(params), order="pinned DESC, sort_order ASC, created_at DESC")
    return {"items": items, "pagination": pagination}


@router.post("/api/reminders", response_model=ReminderOut, status_code=201)
def create_reminder(payload: ReminderCreate, request: Request):
    require_admin(request)
    return create_item(TABLE, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS)


@router.patch("/api/reminders/{reminder_id}", response_model=ReminderOut)
def patch_reminder(reminder_id: str, payload: ReminderUpdate, request: Request):
    require_admin(request)
    return update_item(TABLE, reminder_id, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS)


@router.delete("/api/reminders/{reminder_id}")
def remove_reminder(reminder_id: str, request: Request):
    require_admin(request)
    delete_item(TABLE, reminder_id)
    return {"ok": True, "id": reminder_id}
