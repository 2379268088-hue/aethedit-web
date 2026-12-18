from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, field_validator


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class APIException(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Any = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details
        self.headers = headers


class Pagination(CamelModel):
    page: int
    page_size: int
    total_items: int
    total_pages: int


class AuthLoginRequest(CamelModel):
    password: str


class AuthStatusResponse(CamelModel):
    authenticated: bool
    password_configured: bool


class ExifInfo(CamelModel):
    camera: str = ""
    lens: str = ""
    focal_length: str = ""
    aperture: str = ""
    shutter_speed: str = ""
    iso: str = ""
    taken_at: str = ""


def _validate_safe_url(value: str | None) -> str | None:
    if value is None or value == "":
        return value
    if value.startswith(("/uploads/", "/assets/")):
        return value
    if value.startswith(("http://", "https://")):
        return value
    raise ValueError("URL must be empty, a local upload/asset path, or HTTP(S)")


class UploadResponse(CamelModel):
    id: str
    url: str
    thumb_url: str
    filename: str
    mime_type: str
    size_bytes: int
    width: int
    height: int
    aspect_ratio: float
    exif: ExifInfo
    text_content: str | None = None


class URLModel(CamelModel):
    @field_validator(
        "repo_url",
        "demo_url",
        "cover_url",
        "image_url",
        "diagram_url",
        "bilibili_qr_url",
        "x_qr_url",
        mode="before",
        check_fields=False,
    )
    @classmethod
    def safe_url(cls, value: Any) -> Any:
        return _validate_safe_url(value)


class ProjectFields(URLModel):
    title: str = ""
    subtitle: str = ""
    summary: str = ""
    content_md: str = ""
    cover_url: str = ""
    canvas_preset: Literal["wind", "winter"] | None = None
    gallery_urls: list[str] = []
    tags: list[str] = []
    year: int = 0
    status: Literal["completed", "in_progress", "archived"] = "completed"
    repo_url: str = ""
    demo_url: str = ""
    featured: bool = False
    sort_order: int = 0


class ProjectCreate(ProjectFields):
    slug: str = ""
    id: str | None = None


class ProjectUpdate(ProjectFields):
    pass


class ProjectOut(ProjectFields):
    id: str
    slug: str
    created_at: str
    updated_at: str


class PaginationResponse(CamelModel):
    items: list[Any]
    pagination: Pagination


class ProjectListResponse(CamelModel):
    items: list[ProjectOut]
    pagination: Pagination


class CodeNoteFields(URLModel):
    title: str = ""
    subtitle: str = ""
    language: str = ""
    summary: str = ""
    code_snippet: str = ""
    analysis_md: str = ""
    interactive_demo: Literal["inertia"] | None = None
    diagram_url: str = ""
    repo_url: str = ""
    file_path: str = ""
    tags: list[str] = []
    source_type: Literal["manual", "agent"] = "manual"
    featured: bool = False
    sort_order: int = 0


class CodeNoteCreate(CodeNoteFields):
    id: str | None = None
    slug: str = ""


class CodeNoteUpdate(CodeNoteFields):
    pass


class CodeNoteOut(CodeNoteFields):
    id: str
    slug: str
    created_at: str
    updated_at: str


class CodeNoteListResponse(CamelModel):
    items: list[CodeNoteOut]
    pagination: Pagination


class CodeAgentStatusResponse(CamelModel):
    available: bool
    endpoint: str = ""


class CodeAgentIngestRequest(CamelModel):
    title: str
    content: str
    file_path: str = ""
    language: str = ""


class CodeAgentTriggerRequest(CamelModel):
    prompt: str
    file_path: str = ""


class PhotoFields(URLModel):
    title: str = ""
    caption: str = ""
    location: str = ""
    taken_at: str = ""
    series: str = ""
    image_url: str = ""
    thumb_url: str = ""
    canvas_preset: Literal["window", "breath"] | None = None
    width: int = 0
    height: int = 0
    aspect_ratio: float = 0.0
    camera: str = ""
    lens: str = ""
    focal_length: str = ""
    aperture: str = ""
    shutter_speed: str = ""
    iso: str = ""
    featured: bool = False
    sort_order: int = 0


class PhotoCreate(PhotoFields):
    id: str | None = None


class PhotoUpdate(PhotoFields):
    pass


class PhotoOut(PhotoFields):
    id: str
    created_at: str
    updated_at: str


class PhotoListResponse(CamelModel):
    items: list[PhotoOut]
    pagination: Pagination


class ReminderFields(CamelModel):
    category: str = ""
    title: str = ""
    body: str = ""
    note_date: str = ""
    pinned: bool = False
    archived: bool = False
    sort_order: int = 0


class ReminderCreate(ReminderFields):
    id: str | None = None


class ReminderUpdate(ReminderFields):
    pass


class ReminderOut(ReminderFields):
    id: str
    created_at: str
    updated_at: str


class ReminderListResponse(CamelModel):
    items: list[ReminderOut]
    pagination: Pagination


class SiteSettingsOut(URLModel):
    about_headline: str = ""
    about_paragraphs: list[str] = []
    about_signature: str = ""
    visit_headline: str = ""
    visit_intro: str = ""
    bilibili_qr_url: str = ""
    bilibili_label: str = ""
    bilibili_note: str = ""
    x_qr_url: str = ""
    x_label: str = ""
    x_note: str = ""
    updated_at: str = ""


class SiteSettingsUpdate(URLModel):
    about_headline: str = ""
    about_paragraphs: list[str] = []
    about_signature: str = ""
    visit_headline: str = ""
    visit_intro: str = ""
    bilibili_qr_url: str = ""
    bilibili_label: str = ""
    bilibili_note: str = ""
    x_qr_url: str = ""
    x_label: str = ""
    x_note: str = ""
