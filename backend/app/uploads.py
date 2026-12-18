from __future__ import annotations

import io
import re
import uuid
from pathlib import Path

from fastapi import UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

from .config import Settings
from .schemas import APIException, ExifInfo, UploadResponse

CATEGORIES = {"project", "photo", "code", "qr", "general"}
TEXT_EXTENSIONS = {
    ".md", ".txt", ".py", ".ts", ".tsx", ".js", ".jsx", ".json", ".css", ".html",
    ".rs", ".go", ".cpp", ".c", ".h", ".java", ".sh", ".yaml", ".yml", ".sql",
}
_FILENAME_RE = re.compile(r"^[0-9a-f]{32}(?:_thumb)?\.(?:webp|png|jpe?g|gif|txt|md|py|ts|tsx|js|jsx|json|css|html|rs|go|cpp|c|h|java|sh|yaml|yml|sql)$", re.I)


def _error(status: int, code: str, message: str) -> APIException:
    return APIException(status, code, message)


async def _read_limited(file: UploadFile, limit: int) -> bytes:
    chunks: list[bytes] = []
    size = 0
    while True:
        chunk = await file.read(min(1024 * 1024, limit + 1 - size))
        if not chunk:
            break
        size += len(chunk)
        if size > limit:
            raise _error(413, "FILE_TOO_LARGE", "Uploaded file exceeds the permitted size")
        chunks.append(chunk)
    return b"".join(chunks)


def _exif_value(value: object) -> str:
    try:
        if isinstance(value, bytes):
            return value.decode("utf-8", "replace").strip("\x00 ")
        if isinstance(value, tuple):
            return ", ".join(_exif_value(item) for item in value)
        if hasattr(value, "numerator") and hasattr(value, "denominator"):
            denominator = int(getattr(value, "denominator"))
            numerator = float(getattr(value, "numerator"))
            return str(round(numerator / denominator, 3)) if denominator else ""
        return str(value).strip()
    except (ValueError, TypeError, ZeroDivisionError):
        return ""


def _extract_exif(image: Image.Image) -> ExifInfo:
    try:
        raw = image.getexif()
        exif = raw.get_ifd(0x8769) if hasattr(raw, "get_ifd") else {}
        make = _exif_value(raw.get(271, ""))
        model = _exif_value(raw.get(272, ""))
        lens = _exif_value(exif.get(42036, ""))
        focal = _exif_value(exif.get(37386, ""))
        aperture = _exif_value(exif.get(33437, ""))
        shutter = _exif_value(exif.get(33434, ""))
        iso = _exif_value(exif.get(34855, ""))
        taken = _exif_value(raw.get(36867, raw.get(306, "")))
        return ExifInfo(
            camera=" ".join(part for part in (make, model) if part),
            lens=lens,
            focal_length=focal,
            aperture=aperture,
            shutter_speed=shutter,
            iso=iso,
            taken_at=taken,
        )
    except Exception:
        return ExifInfo()


async def save_uploaded_file(file: UploadFile, category: str, settings: Settings) -> UploadResponse:
    if category not in CATEGORIES:
        raise _error(400, "INVALID_CATEGORY", "Upload category is not allowed")

    original_name = Path(file.filename or "upload").name
    extension = Path(original_name).suffix.lower()
    is_text = category == "code" and extension in TEXT_EXTENSIONS
    limit = settings.max_text_bytes if is_text else settings.max_image_bytes
    content = await _read_limited(file, limit)
    upload_dir = settings.data_dir / "uploads" / category
    upload_dir.mkdir(parents=True, exist_ok=True)
    identifier = uuid.uuid4().hex

    if is_text:
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise _error(400, "INVALID_TEXT_ENCODING", "Text uploads must be valid UTF-8") from exc
        if "\x00" in text:
            raise _error(400, "INVALID_TEXT_CONTENT", "Text uploads may not contain NUL bytes")
        out_name = f"{identifier}{extension}"
        (upload_dir / out_name).write_text(text, encoding="utf-8")
        return UploadResponse(
            id=identifier, url=f"/uploads/{category}/{out_name}", thumb_url="",
            filename=original_name, mime_type="text/plain", size_bytes=len(content),
            width=0, height=0, aspect_ratio=0, exif=ExifInfo(), text_content=text,
        )

    try:
        image = Image.open(io.BytesIO(content))
        image_format = (image.format or "").upper()
        if image_format not in {"JPEG", "PNG", "WEBP", "GIF", "MPO"}:
            raise _error(400, "UNSUPPORTED_IMAGE", "Only JPEG, PNG, WebP, GIF, and MPO images are accepted")
        image.verify()
        image = Image.open(io.BytesIO(content))
        exif = _extract_exif(image)
        width, height = image.size
        if width <= 0 or height <= 0:
            raise _error(400, "INVALID_IMAGE", "Image dimensions are invalid")
        animated_gif = image_format == "GIF" and getattr(image, "is_animated", False)
        if animated_gif:
            out_name = f"{identifier}.gif"
            (upload_dir / out_name).write_bytes(content)
            thumb_source = ImageOps.exif_transpose(image.copy()).convert("RGBA")
        else:
            image = ImageOps.exif_transpose(image)
            if image_format in {"JPEG", "WEBP", "MPO"}:
                image.thumbnail((2800, 2800), Image.Resampling.LANCZOS)
                out_name = f"{identifier}.webp"
                image.convert("RGB").save(upload_dir / out_name, "WEBP", quality=90, method=6)
            elif image_format == "PNG" and len(content) <= 4 * 1024 * 1024:
                out_name = f"{identifier}.png"
                image.save(upload_dir / out_name, "PNG", optimize=True)
            else:
                out_name = f"{identifier}.webp"
                image.convert("RGB").save(upload_dir / out_name, "WEBP", quality=90, method=6)
            thumb_source = image.copy()
        thumb_source.thumbnail((960, 960), Image.Resampling.LANCZOS)
        thumb_source.convert("RGB").save(upload_dir / f"{identifier}_thumb.webp", "WEBP", quality=86, method=6)
        mime = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp", "GIF": "image/gif", "MPO": "image/jpeg"}[image_format]
        return UploadResponse(
            id=identifier,
            url=f"/uploads/{category}/{out_name}",
            thumb_url=f"/uploads/{category}/{identifier}_thumb.webp",
            filename=original_name,
            mime_type=mime,
            size_bytes=len(content),
            width=width,
            height=height,
            aspect_ratio=width / height,
            exif=exif,
        )
    except APIException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise _error(400, "INVALID_IMAGE", "Uploaded file is not a valid supported image") from exc


def resolve_upload_path(category: str, filename: str, settings: Settings) -> Path:
    if category not in CATEGORIES or not _FILENAME_RE.fullmatch(filename):
        raise _error(404, "UPLOAD_NOT_FOUND", "Upload was not found")
    root = (settings.data_dir / "uploads").resolve()
    candidate = (root / category / filename).resolve()
    if candidate.parent != (root / category).resolve() or not candidate.is_relative_to(root):
        raise _error(404, "UPLOAD_NOT_FOUND", "Upload was not found")
    return candidate


def safe_delete_upload_url(url: str, settings: Settings) -> None:
    if not url.startswith("/uploads/"):
        return
    parts = url.split("/")
    if len(parts) != 4 or not parts[2] or not parts[3]:
        return
    category, filename = parts[2], parts[3]
    try:
        path = resolve_upload_path(category, filename, settings)
    except APIException:
        return
    root = (settings.data_dir / "uploads").resolve()
    if not path.is_relative_to(root) or len(path.relative_to(root).parts) < 2:
        return
    path.unlink(missing_ok=True)
    if not filename.endswith("_thumb.webp"):
        thumb = resolve_upload_path(category, f"{Path(filename).stem}_thumb.webp", settings)
        thumb.unlink(missing_ok=True)
