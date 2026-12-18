from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.app.config import reset_settings
from backend.app.main import create_app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("AETH_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("AETH_ADMIN_PASSWORD", "winter-secret")
    monkeypatch.setenv("AETH_CODE_AGENT_TOKEN", "agent-secret")
    monkeypatch.setenv("AETH_COOKIE_SECURE", "false")
    reset_settings()
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
    reset_settings()


def login(client: TestClient) -> None:
    response = client.post("/api/auth/login", json={"password": "winter-secret"})
    assert response.status_code == 200


def test_health_security_and_seeded_resources(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["x-content-type-options"] == "nosniff"
    for path in ("/api/projects", "/api/code-notes", "/api/photos", "/api/reminders", "/api/site-settings"):
        result = client.get(path)
        assert result.status_code == 200
        if path != "/api/site-settings":
            assert result.json()["items"]


def test_unauthorized_writes_and_login_rate_limit(client):
    assert client.post("/api/projects", json={"title": "blocked"}).status_code == 401
    for index in range(10):
        response = client.post("/api/auth/login", json={"password": f"wrong-{index}"})
        assert response.status_code == 401
    assert client.post("/api/auth/login", json={"password": "winter-secret"}).status_code == 429


def test_login_logout_and_auth_status(client):
    failed = client.post("/api/auth/login", json={"password": "wrong"})
    assert failed.status_code == 401
    response = client.post("/api/auth/login", json={"password": "winter-secret"})
    assert response.status_code == 200
    assert response.cookies.get("aeth_session")
    assert "httponly" in response.headers.get("set-cookie", "").lower()
    assert client.get("/api/auth/me").json()["authenticated"] is True
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").json()["authenticated"] is False


def test_upload_image_magic_and_markdown(client):
    login(client)
    image = Image.new("RGB", (12, 8), "white")
    stream = io.BytesIO()
    image.save(stream, format="PNG")
    uploaded = client.post("/api/uploads", data={"category": "photo"}, files={"file": ("lake.png", stream.getvalue(), "image/png")})
    assert uploaded.status_code == 201
    payload = uploaded.json()
    assert payload["width"] == 12
    fetched = client.get(payload["url"])
    assert fetched.status_code == 200
    assert fetched.headers["cache-control"].startswith("public")
    fake = client.post("/api/uploads", data={"category": "photo"}, files={"file": ("fake.png", b"not a png", "image/png")})
    assert fake.status_code in (400, 422)
    text = client.post("/api/uploads", data={"category": "code"}, files={"file": ("note.md", b"# Winter", "text/markdown")})
    assert text.status_code == 201
    assert text.json()["textContent"] == "# Winter"


def test_full_crud_resources_and_settings(client):
    login(client)
    project = client.post("/api/projects", json={"title": "A quiet lake", "tags": ["lake"]})
    assert project.status_code == 201
    project_id = project.json()["id"]
    assert client.patch(f"/api/projects/{project_id}", json={"summary": "Still water"}).json()["summary"] == "Still water"
    assert client.delete(f"/api/projects/{project_id}").json()["ok"]

    note = client.post("/api/code-notes", json={"title": "Exponential easing", "language": "python"})
    assert note.status_code == 201
    note_id = note.json()["id"]
    assert client.patch(f"/api/code-notes/{note_id}", json={"summary": "A note"}).status_code == 200
    assert client.delete(f"/api/code-notes/{note_id}").status_code == 200

    photo = client.post("/api/photos", json={"title": "Window light"})
    assert photo.status_code == 201
    photo_id = photo.json()["id"]
    assert client.patch(f"/api/photos/{photo_id}", json={"caption": "Blue hour"}).status_code == 200
    assert client.delete(f"/api/photos/{photo_id}").status_code == 200

    reminder = client.post("/api/reminders", json={"category": "Idea", "title": "Wait"})
    assert reminder.status_code == 201
    reminder_id = reminder.json()["id"]
    assert client.patch(f"/api/reminders/{reminder_id}", json={"pinned": True}).status_code == 200
    assert client.delete(f"/api/reminders/{reminder_id}").status_code == 200

    settings = client.patch("/api/site-settings", json={"about_headline": "Between code and feeling"})
    assert settings.status_code == 200
    assert client.get("/api/site-settings").json()["aboutHeadline"] == "Between code and feeling"


def test_code_agent_contract(client):
    status = client.get("/api/code-agent/status").json()
    assert status["connected"] is False
    assert status["mode"] == "placeholder"
    assert client.post("/api/code-agent/trigger", json={"prompt": "analyze"}).status_code == 401
    login(client)
    trigger = client.post("/api/code-agent/trigger", json={"prompt": "analyze"})
    assert trigger.status_code == 501
    payload = {"title": "Agent note", "content": "Analysis", "filePath": "src/main.py", "language": "python"}
    assert client.post("/api/code-agent/ingest", json=payload).status_code == 201
    client.post("/api/auth/logout")
    ingested = client.post("/api/code-agent/ingest", json=payload, headers={"X-Agent-Token": "agent-secret"})
    assert ingested.status_code == 401
    ingested = client.post("/api/code-agent/ingest", json=payload, headers={"Authorization": "Bearer agent-secret"})
    assert ingested.status_code == 201
