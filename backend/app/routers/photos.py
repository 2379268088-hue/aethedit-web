from __future__ import annotations

from fastapi import APIRouter, Request

from ..schemas import PhotoCreate, PhotoListResponse, PhotoOut, PhotoUpdate
from ..security import require_admin
from . import clean_unused_uploads, create_item, delete_item, get_item, list_items, update_item

router = APIRouter()
TABLE = "photos"
JSON_FIELDS: set[str] = set()
BOOL_FIELDS = {"featured"}


@router.get("/api/photos", response_model=PhotoListResponse)
def photos(series: str | None = None, page: int = 1, pageSize: int = 60):
    where, params = (" WHERE series = ?", (series,)) if series else ("", ())
    items, pagination = list_items(TABLE, page, pageSize, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, where=where, params=params)
    return {"items": items, "pagination": pagination}


@router.get("/api/photos/{photo_id}", response_model=PhotoOut)
def photo(photo_id: str):
    return get_item(TABLE, photo_id, JSON_FIELDS, BOOL_FIELDS)


@router.post("/api/photos", response_model=PhotoOut, status_code=201)
def create_photo(payload: PhotoCreate, request: Request):
    require_admin(request)
    return create_item(TABLE, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS)


@router.patch("/api/photos/{photo_id}", response_model=PhotoOut)
def patch_photo(photo_id: str, payload: PhotoUpdate, request: Request):
    require_admin(request)
    return update_item(TABLE, photo_id, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS)


@router.delete("/api/photos/{photo_id}")
def remove_photo(photo_id: str, request: Request):
    require_admin(request)
    item = get_item(TABLE, photo_id, JSON_FIELDS, BOOL_FIELDS)
    delete_item(TABLE, photo_id)
    clean_unused_uploads([item.get("image_url", ""), item.get("thumb_url", "")], TABLE, photo_id)
    return {"ok": True, "id": photo_id}
