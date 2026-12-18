from __future__ import annotations

import json
import math
import re
from typing import Any

from fastapi import Request
from pydantic import BaseModel

from ..database import get_conn, slugify, utc_now_iso
from ..schemas import APIException, Pagination


def dump_model(model: BaseModel, *, exclude_unset: bool = False) -> dict[str, Any]:
    return model.model_dump(by_alias=False, exclude_unset=exclude_unset)


def encode_value(value: Any) -> Any:
    if isinstance(value, (list, dict)):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, bool):
        return int(value)
    return value


def decode_row(row: Any, json_fields: set[str], bool_fields: set[str]) -> dict[str, Any]:
    result = dict(row)
    for field in json_fields:
        if field in result:
            try:
                result[field] = json.loads(result[field])
            except (TypeError, json.JSONDecodeError):
                result[field] = []
    for field in bool_fields:
        if field in result:
            result[field] = bool(result[field])
    return result


def paginate(page: int, page_size: int, total: int) -> Pagination:
    return Pagination(
        page=page,
        page_size=page_size,
        total_items=total,
        total_pages=math.ceil(total / page_size) if total else 0,
    )


def bounded_pagination(page: int, page_size: int) -> None:
    if page < 1 or page_size < 1 or page_size > 200:
        raise APIException(422, "INVALID_PAGINATION", "Page must be positive and page size must be between 1 and 200")


def get_item(table: str, identifier: str, json_fields: set[str], bool_fields: set[str]) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (identifier,)).fetchone()
    if row is None:
        raise APIException(404, "NOT_FOUND", "The requested item was not found")
    return decode_row(row, json_fields, bool_fields)


def create_item(table: str, model: BaseModel, *, json_fields: set[str], bool_fields: set[str], slug: bool = False, forced: dict[str, Any] | None = None) -> dict[str, Any]:
    values = dump_model(model)
    identifier = values.pop("id", None) or __import__("uuid").uuid4().hex
    now = utc_now_iso()
    values["id"] = identifier
    if slug:
        values["slug"] = values.get("slug") or slugify(values.get("title", ""))
    values.update({"created_at": now, "updated_at": now})
    if forced:
        values.update(forced)
    columns = list(values)
    encoded = [encode_value(values[column]) for column in columns]
    try:
        with get_conn() as conn:
            conn.execute(
                f"INSERT INTO {table} ({','.join(columns)}) VALUES ({','.join('?' for _ in columns)})",
                encoded,
            )
    except Exception as exc:
        if "UNIQUE constraint failed" in str(exc):
            raise APIException(409, "DUPLICATE_ID", "An item with this identifier already exists") from exc
        raise
    return get_item(table, identifier, json_fields, bool_fields)


def update_item(table: str, identifier: str, model: BaseModel, *, json_fields: set[str], bool_fields: set[str], slug: bool = False, forced: dict[str, Any] | None = None) -> dict[str, Any]:
    current = get_item(table, identifier, json_fields, bool_fields)
    changes = dump_model(model, exclude_unset=True)
    changes.pop("id", None)
    if slug and "slug" in changes and not changes["slug"]:
        changes["slug"] = slugify(changes.get("title", current.get("title", "")))
    if forced:
        changes.update(forced)
    if changes:
        changes["updated_at"] = utc_now_iso()
        assignments = ",".join(f"{key} = ?" for key in changes)
        try:
            with get_conn() as conn:
                conn.execute(
                    f"UPDATE {table} SET {assignments} WHERE id = ?",
                    [encode_value(value) for value in changes.values()] + [identifier],
                )
        except Exception as exc:
            if "UNIQUE constraint failed" in str(exc):
                raise APIException(409, "DUPLICATE_ID", "An item with this identifier already exists") from exc
            raise
    return get_item(table, identifier, json_fields, bool_fields)


def delete_item(table: str, identifier: str) -> None:
    with get_conn() as conn:
        cursor = conn.execute(f"DELETE FROM {table} WHERE id = ?", (identifier,))
    if cursor.rowcount == 0:
        raise APIException(404, "NOT_FOUND", "The requested item was not found")


def list_items(
    table: str,
    page: int,
    page_size: int,
    *,
    json_fields: set[str],
    bool_fields: set[str],
    where: str = "",
    params: tuple[Any, ...] = (),
    order: str = "featured DESC, sort_order ASC, created_at DESC",
) -> tuple[list[dict[str, Any]], Pagination]:
    bounded_pagination(page, page_size)
    with get_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM {table}{where}", params).fetchone()[0]
        rows = conn.execute(
            f"SELECT * FROM {table}{where} ORDER BY {order} LIMIT ? OFFSET ?",
            params + (page_size, (page - 1) * page_size),
        ).fetchall()
    return [decode_row(row, json_fields, bool_fields) for row in rows], paginate(page, page_size, total)


def clean_unused_uploads(urls: list[str], table: str, identifier: str) -> None:
    from ..config import get_settings
    from ..uploads import safe_delete_upload_url

    settings = get_settings()
    candidates = {url for url in urls if isinstance(url, str) and url.startswith("/uploads/")}
    with get_conn() as conn:
        for url in candidates:
            count = 0
            for row in conn.execute(f"SELECT * FROM {table} WHERE id != ?", (identifier,)):
                for value in dict(row).values():
                    if value == url:
                        count += 1
                        break
                    if isinstance(value, str) and value.startswith("["):
                        try:
                            if url in json.loads(value):
                                count += 1
                                break
                        except json.JSONDecodeError:
                            pass
            if count == 0:
                safe_delete_upload_url(url, settings)


def id_from_request(request: Request, name: str) -> str:
    return request.path_params[name]
