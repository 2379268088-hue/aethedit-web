from __future__ import annotations

from fastapi import APIRouter, Request

from ..schemas import ProjectCreate, ProjectListResponse, ProjectOut, ProjectUpdate
from ..security import require_admin
from . import clean_unused_uploads, create_item, delete_item, get_item, list_items, update_item

router = APIRouter()
TABLE = "projects"
JSON_FIELDS = {"gallery_urls", "tags"}
BOOL_FIELDS = {"featured"}


@router.get("/api/projects", response_model=ProjectListResponse)
def projects(tag: str | None = None, status: str | None = None, page: int = 1, pageSize: int = 50):
    clauses, params = [], []
    if tag:
        clauses.append("EXISTS (SELECT 1 FROM json_each(projects.tags) WHERE value = ?)")
        params.append(tag)
    if status:
        clauses.append("status = ?")
        params.append(status)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    items, pagination = list_items(TABLE, page, pageSize, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, where=where, params=tuple(params))
    return {"items": items, "pagination": pagination}


@router.get("/api/projects/{project_id}", response_model=ProjectOut)
def project(project_id: str):
    return get_item(TABLE, project_id, JSON_FIELDS, BOOL_FIELDS)


@router.post("/api/projects", response_model=ProjectOut, status_code=201)
def create_project(payload: ProjectCreate, request: Request):
    require_admin(request)
    return create_item(TABLE, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, slug=True)


@router.patch("/api/projects/{project_id}", response_model=ProjectOut)
def patch_project(project_id: str, payload: ProjectUpdate, request: Request):
    require_admin(request)
    return update_item(TABLE, project_id, payload, json_fields=JSON_FIELDS, bool_fields=BOOL_FIELDS, slug=True)


@router.delete("/api/projects/{project_id}")
def remove_project(project_id: str, request: Request):
    require_admin(request)
    item = get_item(TABLE, project_id, JSON_FIELDS, BOOL_FIELDS)
    delete_item(TABLE, project_id)
    clean_unused_uploads([item.get("cover_url", ""), *item.get("gallery_urls", [])], TABLE, project_id)
    return {"ok": True, "id": project_id}
