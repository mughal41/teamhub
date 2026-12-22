"""PostgreSQL-backed rate limiting for authentication and sensitive endpoints."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta

from django.conf import settings
from django.http import HttpRequest, JsonResponse
from psycopg import AsyncConnection

from apps.platform.db import acquire_connection
from apps.platform.http import error_response


async def enforce_rate_limit(
    conn: AsyncConnection,
    *,
    bucket_key: str,
    limit: int,
    window_seconds: int,
) -> tuple[bool, int]:
    """Increment rate-limit bucket atomically and return (allowed, retry_after_seconds)."""
    now = datetime.now(UTC)
    window_delta = timedelta(seconds=window_seconds)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO platform_rate_limit_bucket (
                bucket_key, window_started_at, hit_count, updated_at
            )
            VALUES (%s, %s, 1, %s)
            ON CONFLICT (bucket_key) DO UPDATE
            SET
                window_started_at = CASE
                    WHEN platform_rate_limit_bucket.window_started_at <= (%s - %s::interval)
                    THEN %s
                    ELSE platform_rate_limit_bucket.window_started_at
                END,
                hit_count = CASE
                    WHEN platform_rate_limit_bucket.window_started_at <= (%s - %s::interval)
                    THEN 1
                    ELSE platform_rate_limit_bucket.hit_count + 1
                END,
                updated_at = %s
            RETURNING window_started_at, hit_count
            """,
            (
                bucket_key,
                now,
                now,
                now,
                f"{window_seconds} seconds",
                now,
                now,
                f"{window_seconds} seconds",
                now,
            ),
        )
        row = await cur.fetchone()

    assert row is not None
    window_started_at, hit_count = row
    if hit_count <= limit:
        return True, 0

    reset_at = window_started_at + window_delta
    remaining = max(1, math.ceil((reset_at - now).total_seconds()))
    return False, remaining


async def check_auth_throttle(
    request: HttpRequest,
    *,
    scope: str,
    identifier: str | None = None,
) -> JsonResponse | None:
    """Enforce rate limits on authentication endpoints by IP and optional identifier."""
    limit = int(getattr(settings, "AUTH_RATE_LIMIT", 10))
    window_seconds = int(getattr(settings, "AUTH_RATE_WINDOW_SECONDS", 60))
    client_ip = (request.META.get("REMOTE_ADDR") or "unknown")[:64]

    keys = [f"auth:{scope}:ip:{client_ip}"]
    if identifier:
        keys.append(f"auth:{scope}:id:{identifier.strip().lower()[:120]}")

    async with acquire_connection() as conn:
        async with conn.transaction():
            for key in keys:
                allowed, retry_after = await enforce_rate_limit(
                    conn,
                    bucket_key=key,
                    limit=limit,
                    window_seconds=window_seconds,
                )
                if not allowed:
                    resp = error_response(
                        request,
                        status=429,
                        code="rate_limited",
                        message="Too many authentication attempts. Please try again later.",
                    )
                    resp["Retry-After"] = str(retry_after)
                    return resp
    return None
