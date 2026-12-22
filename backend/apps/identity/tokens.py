"""Single-use hashed token repository for invitations and password resets."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from psycopg import AsyncConnection

from apps.identity.security import generate_opaque_token, hash_token
from apps.platform.db import set_bootstrap_invite_context, set_tenant_context

PASSWORD_RESET_TTL_SECONDS = 30 * 60
INVITE_TTL_SECONDS = 7 * 24 * 60 * 60


@dataclass(frozen=True, slots=True)
class ConsumedInviteToken:
    token_id: uuid.UUID
    invite_id: uuid.UUID
    org_id: uuid.UUID
    email: str


async def issue_password_reset_token(
    conn: AsyncConnection,
    *,
    email: str,
    ttl_seconds: int = PASSWORD_RESET_TTL_SECONDS,
) -> tuple[uuid.UUID, str] | None:
    """Issue a hashed single-use password reset token if an active user exists."""
    email_norm = email.strip().lower()
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT id FROM identity_user WHERE LOWER(email) = %s AND is_active = true",
            (email_norm,),
        )
        row = await cur.fetchone()
    if row is None:
        return None

    user_id = row[0]
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=ttl_seconds)
    token_id = uuid.uuid4()
    raw_token = generate_opaque_token()
    digest = hash_token(raw_token)

    await conn.execute(
        """
        UPDATE identity_token
        SET revoked_at = %s
        WHERE user_id = %s
          AND purpose = 'password_reset'
          AND consumed_at IS NULL
          AND revoked_at IS NULL
        """,
        (now, user_id),
    )
    await conn.execute(
        """
        INSERT INTO identity_token (
            id, purpose, token_hash, user_id, invite_id, email,
            expires_at, consumed_at, revoked_at, created_at
        )
        VALUES (%s, 'password_reset', %s, %s, NULL, %s, %s, NULL, NULL, %s)
        """,
        (token_id, digest, user_id, email_norm, expires_at, now),
    )
    return token_id, raw_token


async def consume_password_reset_token(
    conn: AsyncConnection,
    *,
    raw_token: str,
) -> uuid.UUID | None:
    """Atomically consume a valid single-use password reset token and return user_id."""
    digest = hash_token(raw_token)
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE identity_token
            SET consumed_at = %s
            WHERE token_hash = %s
              AND purpose = 'password_reset'
              AND consumed_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > %s
            RETURNING user_id
            """,
            (now, digest, now),
        )
        row = await cur.fetchone()
    return row[0] if row is not None else None


async def create_invitation(
    conn: AsyncConnection,
    *,
    org_id: uuid.UUID,
    email: str,
    invited_by_membership_id: uuid.UUID | None = None,
    ttl_seconds: int = INVITE_TTL_SECONDS,
) -> tuple[uuid.UUID, str]:
    """Create a pending tenant invitation and its hashed single-use invite token."""
    await set_tenant_context(conn, org_id=org_id)
    email_norm = email.strip().lower()
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=ttl_seconds)
    invite_id = uuid.uuid4()
    token_id = uuid.uuid4()
    raw_token = generate_opaque_token()
    digest = hash_token(raw_token)

    await conn.execute(
        """
        INSERT INTO tenancy_invite (
            id, org_id, email, invited_by_membership_id, status,
            expires_at, accepted_at, created_at, updated_at
        )
        VALUES (%s, %s, %s, %s, 'pending', %s, NULL, %s, %s)
        """,
        (invite_id, org_id, email_norm, invited_by_membership_id, expires_at, now, now),
    )
    await conn.execute(
        """
        INSERT INTO identity_token (
            id, purpose, token_hash, user_id, invite_id, email,
            expires_at, consumed_at, revoked_at, created_at
        )
        VALUES (%s, 'invite', %s, NULL, %s, %s, %s, NULL, NULL, %s)
        """,
        (token_id, digest, invite_id, email_norm, expires_at, now),
    )
    return invite_id, raw_token


async def consume_invitation_token(
    conn: AsyncConnection,
    *,
    raw_token: str,
) -> ConsumedInviteToken | None:
    """Atomically consume a single-use invite token and mark its invite accepted."""
    digest = hash_token(raw_token)
    now = datetime.now(UTC)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE identity_token
            SET consumed_at = %s
            WHERE token_hash = %s
              AND purpose = 'invite'
              AND consumed_at IS NULL
              AND revoked_at IS NULL
              AND expires_at > %s
            RETURNING id, invite_id, email
            """,
            (now, digest, now),
        )
        token_row = await cur.fetchone()

    if token_row is None or token_row[1] is None:
        return None

    token_id, invite_id, email = token_row
    await set_bootstrap_invite_context(conn, invite_id=invite_id)
    async with conn.cursor() as cur:
        await cur.execute(
            """
            UPDATE tenancy_invite
            SET status = 'accepted',
                accepted_at = %s,
                updated_at = %s
            WHERE id = %s
              AND status = 'pending'
              AND expires_at > %s
            RETURNING org_id
            """,
            (now, now, invite_id, now),
        )
        invite_row = await cur.fetchone()

    if invite_row is None:
        return None

    return ConsumedInviteToken(
        token_id=token_id,
        invite_id=invite_id,
        org_id=invite_row[0],
        email=email,
    )
