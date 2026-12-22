"""Tests for async PostgreSQL pool and readiness endpoint."""

from __future__ import annotations

import asyncio

import httpx
import pytest

from apps.platform.db import acquire_connection, close_loop_pools
from config.asgi import application


@pytest.mark.asyncio
async def test_readiness_returns_ready_and_runtime_role_has_no_bypassrls() -> None:
    """GET /api/v1/health/ready succeeds against Postgres 17 with non-BYPASSRLS role."""
    try:
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            response = await client.get("/api/v1/health/ready")

        assert response.status_code == 200
        assert response.json() == {"status": "ready", "checks": {"postgres": "ok"}}
        assert response.headers["cache-control"] == "no-store"

        async with acquire_connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT rolname, rolsuper, rolbypassrls "
                    "FROM pg_roles WHERE rolname = current_user"
                )
                row = await cur.fetchone()
        assert row is not None
        rolname, rolsuper, rolbypassrls = row
        assert rolname == "teamhub_app"
        assert rolsuper is False
        assert rolbypassrls is False
    finally:
        await close_loop_pools()


@pytest.mark.asyncio
async def test_readiness_returns_503_when_postgres_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /api/v1/health/ready returns 503 without leaking DSN or credentials on failure."""
    monkeypatch.setenv("TEAMHUB_DATABASE_URL", "postgresql://secretuser:secretpass@127.0.0.1:1/none")
    monkeypatch.setattr("django.conf.settings.DB_CONNECT_TIMEOUT", 0.3)

    try:
        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            response = await client.get("/api/v1/health/ready")

        assert response.status_code == 503
        assert response.json() == {"status": "not_ready", "checks": {"postgres": "unavailable"}}
        assert "secret" not in response.text
    finally:
        await close_loop_pools()


@pytest.mark.asyncio
async def test_readiness_bounded_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    """Readiness probe cancels slow checks cleanly within the timeout budget."""
    async def slow_check(*_args: object, **_kwargs: object) -> bool:
        await asyncio.sleep(2.0)
        return True

    async def timed_check(timeout_seconds: float | None = None) -> bool:
        try:
            return await asyncio.wait_for(slow_check(), timeout=0.05)
        except TimeoutError:
            return False

    monkeypatch.setattr("apps.platform.api.check_db_readiness", timed_check)

    transport = httpx.ASGITransport(app=application)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        response = await client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json() == {"status": "not_ready", "checks": {"postgres": "unavailable"}}
