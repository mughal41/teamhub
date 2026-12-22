"""Tests for ASGI liveness endpoint."""

from __future__ import annotations

import httpx
import pytest

from config.asgi import application
from tests.db_helpers import obtain_csrf_header


@pytest.mark.asyncio
async def test_liveness_returns_ok_without_dependency_io(monkeypatch: pytest.MonkeyPatch) -> None:
    """GET /api/v1/health/live succeeds even when DB config points nowhere."""
    monkeypatch.setenv("TEAMHUB_DATABASE_URL", "postgresql://invalid:invalid@127.0.0.1:1/none")

    transport = httpx.ASGITransport(app=application)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/health/live", headers={"X-Request-ID": "req-live-1"})

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["x-request-id"] == "req-live-1"
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.asyncio
async def test_liveness_rejects_non_get_methods() -> None:
    """POST /api/v1/health/live returns 405 with standard error envelope."""
    transport = httpx.ASGITransport(app=application)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        csrf_headers = await obtain_csrf_header(client)
        response = await client.post("/api/v1/health/live", headers=csrf_headers)

    assert response.status_code == 405
    body = response.json()
    assert body["code"] == "method_not_allowed"
    assert body["field_errors"] == {}
    assert body["request_id"]
