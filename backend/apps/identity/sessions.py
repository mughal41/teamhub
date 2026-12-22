"""Async server-managed session repository and cookie helpers."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from django.conf import settings
from django.http import HttpRequest, HttpResponse
from psycopg import AsyncConnection

from apps.identity.security import generate_opaque_token, hash_token
from apps.platform.db import set_bootstrap_user_context

SESSION_COOKIE_NAME = "teamhub_session"
SESSION_TTL_SECONDS = 60 * 60 * 12  # 12 hours


@dataclass(frozen=True, slots=True)
class MembershipRecord:
    membership_id: uuid.UUID
    org_id: uuid.UUID
    org_slug: str
    org_name: str
    status: str
    is_org_admin: bool


@dataclass(frozen=True, slots=True)
class AuthenticatedSession:
    session_id: uuid.UUID
    user_id: uuid.UUID
    email: str
    full_name: str
    mfa_enabled: bool
    active_org_id: uuid.UUID | None
    mfa_verified_at: datetime | None
    expires_at: datetime


def extract_client_meta(request: HttpRequest) -> tuple[str, str]:
    """Extract bounded client IP and user-agent metadata."""
    ip = (request.META.get("REMOTE_ADDR") or "")[:64]
    ua = (request.headers.get("User-Agent") or "")[:256]
    return ip, ua


def set_session_cookie(response: HttpResponse, raw_token: str, request: HttpRequest) -> None:
    """Attach opaque session cookie with HttpOnly, SameSite=Lax, and Secure in TLS/prod."""
    is_secure = bool(getattr(settings, "SESSION_COOKIE_SECURE", False)) or request.is_secure()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        secure=is_secure,
        samesite="Lax",
        path="/",
    )


def clear_session_cookie(response: HttpResponse) -> None:
    """Expire the session cookie on logout or invalidation."""
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/", samesite="Lax")


async def list_user_memberships(
    conn: AsyncConnection,
    user_id: uuid.UUID,
) -> list[MembershipRecord]:
    """Fetch active memberships for a user across organizations."""
    await set_bootstrap_user_context(conn, user_id=user_id)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT m.id, m.org_id, o.slug, o.name, m.status, m.is_org_admin
            FROM tenancy_membership m
            JOIN tenancy_organization o ON o.id = m.org_id
            WHERE m.user_id = %s
              AND m.status = 'active'
              AND o.status = 'active'
            ORDER BY o.name ASC
            """,
            (user_id,),
        )
        rows = await cur.fetchall()
    return [
        MembershipRecord(
            membership_id=r[0],
            org_id=r[1],
            org_slug=r[2],
            org_name=r[3],
            status=r[4],
            is_org_admin=r[5],
        )
        for r in rows
    ]


async def create_session(
    conn: AsyncConnection,
    *,
    user_id: uuid.UUID,
    active_org_id: uuid.UUID | None,
    ip_address: str = "",
    user_agent: str = "",
    ttl_seconds: int = SESSION_TTL_SECONDS,
) -> tuple[uuid.UUID, str, datetime]:
    """Create a new opaque server session and return (session_id, raw_token, expires_at)."""
    session_id = uuid.uuid4()
    raw_token = generate_opaque_token()
    digest = hash_token(raw_token)
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=ttl_seconds)

    await conn.execute(
        """
        INSERT INTO identity_session (
            id, user_id, token_hash, active_org_id, mfa_verified_at,
            ip_address, user_agent, expires_at, revoked_at, last_seen_at, created_at
        )
        VALUES (%s, %s, %s, %s, NULL, %s, %s, %s, NULL, %s, %s)
        """,
        (session_id, user_id, digest, active_org_id, ip_address, user_agent, expires_at, now, now),
    )
    return session_id, raw_token, expires_at


async def lookup_session_by_token(
    conn: AsyncConnection,
    raw_token: str,
) -> AuthenticatedSession | None:
    """Resolve an active, unrevoked, unexpired session from raw cookie token."""
    if not raw_token:
        return None
    digest = hash_token(raw_token)
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                s.id,
                u.id,
                u.email,
                u.full_name,
                u.mfa_enabled,
                s.active_org_id,
                s.mfa_verified_at,
                s.expires_at
            FROM identity_session s
            JOIN identity_user u ON u.id = s.user_id
            WHERE s.token_hash = %s
              AND s.revoked_at IS NULL
              AND s.expires_at > %s
              AND u.is_active = true
            """,
            (digest, now),
        )
        row = await cur.fetchone()
    if row is None:
        return None
    return AuthenticatedSession(
        session_id=row[0],
        user_id=row[1],
        email=row[2],
        full_name=row[3],
        mfa_enabled=row[4],
        active_org_id=row[5],
        mfa_verified_at=row[6],
        expires_at=row[7],
    )


async def rotate_session(
    conn: AsyncConnection,
    *,
    session_id: uuid.UUID,
    active_org_id: uuid.UUID | None | object = ...,
    mark_mfa_verified: bool = False,
) -> str | None:
    """Rotate token_hash for an active session; invalidates prior token immediately."""
    new_raw_token = generate_opaque_token()
    new_digest = hash_token(new_raw_token)
    now = datetime.now(UTC)

    if active_org_id is ...:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE identity_session
                SET token_hash = %s,
                    last_seen_at = %s,
                    mfa_verified_at = CASE WHEN %s THEN %s ELSE mfa_verified_at END
                WHERE id = %s
                  AND revoked_at IS NULL
                  AND expires_at > %s
                RETURNING id
                """,
                (new_digest, now, mark_mfa_verified, now, session_id, now),
            )
            row = await cur.fetchone()
    else:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                UPDATE identity_session
                SET token_hash = %s,
                    active_org_id = %s,
                    last_seen_at = %s,
                    mfa_verified_at = CASE WHEN %s THEN %s ELSE mfa_verified_at END
                WHERE id = %s
                  AND revoked_at IS NULL
                  AND expires_at > %s
                RETURNING id
                """,
                (new_digest, active_org_id, now, mark_mfa_verified, now, session_id, now),
            )
            row = await cur.fetchone()
    return new_raw_token if row is not None else None


async def revoke_session_by_token(conn: AsyncConnection, raw_token: str) -> bool:
    """Revoke one session by raw token."""
    if not raw_token:
        return False
    digest = hash_token(raw_token)
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE identity_session
            SET revoked_at = %s
            WHERE token_hash = %s
              AND revoked_at IS NULL
            RETURNING id
            """,
            (now, digest),
        )
        return (await cur.fetchone()) is not None


async def revoke_session_by_id(
    conn: AsyncConnection,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
) -> bool:
    """Revoke one owned session by ID."""
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE identity_session
            SET revoked_at = %s
            WHERE id = %s
              AND user_id = %s
              AND revoked_at IS NULL
            RETURNING id
            """,
            (now, session_id, user_id),
        )
        return (await cur.fetchone()) is not None


async def revoke_all_user_sessions(
    conn: AsyncConnection,
    *,
    user_id: uuid.UUID,
    except_session_id: uuid.UUID | None = None,
) -> int:
    """Revoke all active sessions for a user (optionally keeping one session)."""
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        if except_session_id is not None:
            await cur.execute(
                """
                UPDATE identity_session
                SET revoked_at = %s
                WHERE user_id = %s
                  AND id <> %s
                  AND revoked_at IS NULL
                """,
                (now, user_id, except_session_id),
            )
        else:
            await cur.execute(
                """
                UPDATE identity_session
                SET revoked_at = %s
                WHERE user_id = %s
                  AND revoked_at IS NULL
                """,
                (now, user_id),
            )
        return cur.rowcount or 0
