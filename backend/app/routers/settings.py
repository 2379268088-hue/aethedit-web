from __future__ import annotations

import json

from fastapi import APIRouter, Request

from ..database import get_conn, utc_now_iso
from ..schemas import SiteSettingsOut, SiteSettingsUpdate
from ..security import require_admin

router = APIRouter()


@router.get("/api/site-settings", response_model=SiteSettingsOut)
def site_settings():
    with get_conn() as conn:
        row = conn.execute("SELECT value, updated_at FROM site_settings WHERE key = ?", ("profile",)).fetchone()
    if row is None:
        return SiteSettingsOut()
    value = json.loads(row["value"])
    value["updated_at"] = row["updated_at"]
    return value


@router.patch("/api/site-settings", response_model=SiteSettingsOut)
def patch_site_settings(payload: SiteSettingsUpdate, request: Request):
    require_admin(request)
    with get_conn() as conn:
        row = conn.execute("SELECT value, updated_at FROM site_settings WHERE key = ?", ("profile",)).fetchone()
        profile = json.loads(row["value"]) if row else {}
        profile.update(payload.model_dump(by_alias=False, exclude_unset=True))
        now = utc_now_iso()
        conn.execute(
            "INSERT INTO site_settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            ("profile", json.dumps(profile, ensure_ascii=False), now),
        )
    profile["updated_at"] = now
    return profile
