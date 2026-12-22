"""DB-backed integration tests for same-origin CSRF and PostgreSQL auth throttling."""

from __future__ import annotations

import uuid

import httpx
import pytest

from apps.identity.security import hash_password
from apps.platform.db import acquire_connection, close_loop_pools, set_tenant_context
from config.asgi import application
from tests.db_helpers import cleanup_test_tenants, obtain_csrf_header


@pytest.mark.asyncio
async def test_csrf_same_origin_and_double_submit_enforced() -> None:
    """Reject missing/mismatched CSRF tokens and cross-origin headers with 403."""
    org_id = uuid.uuid4()
    user_id = uuid.uuid4()
    email = f"csrf+{org_id.hex[:6]}@example.com"
    pw_hash = await hash_password("StrongPassword!123")

    try:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO tenancy_organization (id, slug, name, status, timezone, "
                    "created_at, updated_at) VALUES (%s, %s, 'CSRF Org', 'active', 'UTC', "
                    "now(), now())",
                    (org_id, f"csrf-{org_id.hex[:6]}"),
                )
                await conn.execute(
                    "INSERT INTO identity_user (id, email, full_name, password_hash, is_active, "
                    "mfa_enabled, mfa_secret, created_at, updated_at) VALUES "
                    "(%s, %s, 'CSRF User', %s, true, false, '', now(), now())",
                    (user_id, email, pw_hash),
                )
                await set_tenant_context(conn, org_id=org_id)
                await conn.execute(
                    "INSERT INTO tenancy_membership (id, org_id, user_id, status, is_org_admin, "
                    "version, created_at, updated_at) VALUES "
                    "(%s, %s, %s, 'active', false, 1, now(), now())",
                    (uuid.uuid4(), org_id, user_id),
                )

        transport = httpx.ASGITransport(app=application)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            # 1. Missing CSRF cookie/header blocked
            no_csrf = await client.post(
                "/api/v1/auth/login",
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert no_csrf.status_code == 403
            assert no_csrf.json()["code"] == "csrf_token_invalid"

            csrf = await obtain_csrf_header(client)

            # 2. Mismatched CSRF header blocked
            bad_csrf = await client.post(
                "/api/v1/auth/login",
                headers={"X-CSRFToken": "wrong-token"},
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert bad_csrf.status_code == 403
            assert bad_csrf.json()["code"] == "csrf_token_invalid"

            # 3. Cross-origin Origin header blocked even with valid CSRF token
            cross_origin = await client.post(
                "/api/v1/auth/login",
                headers={**csrf, "Origin": "https://attacker.example"},
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert cross_origin.status_code == 403
            assert cross_origin.json()["code"] == "csrf_origin_mismatch"

            # 4. Cross-site Sec-Fetch-Site header blocked
            cross_site = await client.post(
                "/api/v1/auth/login",
                headers={**csrf, "Sec-Fetch-Site": "cross-site"},
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert cross_site.status_code == 403
            assert cross_site.json()["code"] == "csrf_cross_site"

            # 5. Cross-origin Referer blocked when Origin absent
            bad_referer = await client.post(
                "/api/v1/auth/login",
                headers={**csrf, "Referer": "https://attacker.example/form"},
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert bad_referer.status_code == 403
            assert bad_referer.json()["code"] == "csrf_origin_mismatch"

            # 6. Same-origin Origin + valid CSRF succeeds
            ok_login = await client.post(
                "/api/v1/auth/login",
                headers={**csrf, "Origin": "http://testserver", "Sec-Fetch-Site": "same-origin"},
                json={"email": email, "password": "StrongPassword!123"},
            )
            assert ok_login.status_code == 200
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s",
                    (f"%{email}%",),
                )
            await cleanup_test_tenants(conn, [org_id], [user_id])
        await close_loop_pools()


@pytest.mark.asyncio
async def test_auth_throttling_returns_429_after_threshold(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Rate limit repeated login attempts per IP/identifier and emit 429 + Retry-After."""
    monkeypatch.setattr("django.conf.settings.AUTH_RATE_LIMIT", 3)
    monkeypatch.setattr("django.conf.settings.AUTH_RATE_WINDOW_SECONDS", 60)

    tag = uuid.uuid4().hex[:8]
    email = f"throttle+{tag}@example.com"
    client_ip = f"10.0.{int(tag[:2], 16) % 250}.{int(tag[2:4], 16) % 250}"

    try:
        transport = httpx.ASGITransport(app=application, client=(client_ip, 12345))
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            csrf = await obtain_csrf_header(client)

            for _ in range(3):
                resp = await client.post(
                    "/api/v1/auth/login",
                    headers=csrf,
                    json={"email": email, "password": "bad-password"},
                )
                assert resp.status_code == 401

            # 4th attempt within window must be throttled with 429
            blocked = await client.post(
                "/api/v1/auth/login",
                headers=csrf,
                json={"email": email, "password": "bad-password"},
            )
            assert blocked.status_code == 429
            assert blocked.json()["code"] == "rate_limited"
            assert int(blocked.headers["retry-after"]) >= 1
    finally:
        async with acquire_connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM platform_rate_limit_bucket WHERE bucket_key LIKE %s "
                    "OR bucket_key LIKE %s",
                    (f"%{email}%", f"%{client_ip}%"),
                )
        await close_loop_pools()
