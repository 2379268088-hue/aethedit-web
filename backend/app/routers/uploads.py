from __future__ import annotations

from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import FileResponse

from ..config import get_settings
from ..schemas import APIException
from ..security import require_admin
from ..uploads import resolve_upload_path, save_uploaded_file

router = APIRouter()


@router.post("/api/uploads", status_code=201)
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    category: str = Form("general"),
):
    require_admin(request)
    return await save_uploaded_file(file, category, get_settings())


@router.get("/uploads/{category}/{filename}")
def uploaded_file(category: str, filename: str):
    path = resolve_upload_path(category, filename, get_settings())
    if not path.is_file():
        raise APIException(404, "UPLOAD_NOT_FOUND", "Upload was not found")
    return FileResponse(
        path,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
        },
    )
