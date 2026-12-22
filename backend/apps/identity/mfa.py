"""RFC 6238 TOTP MFA and fresh step-up verification helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import UTC, datetime

from apps.identity.sessions import AuthenticatedSession

DEFAULT_STEP_UP_MAX_AGE_SECONDS = 300  # 5 minutes


def generate_totp_secret() -> str:
    """Generate a 160-bit base32-encoded TOTP secret."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def _normalize_b32(secret: str) -> bytes:
    cleaned = secret.strip().upper().replace(" ", "")
    padding = (-len(cleaned)) % 8
    return base64.b32decode(cleaned + ("=" * padding), casefold=True)


def compute_totp(secret: str, *, for_time: int | None = None, step_seconds: int = 30) -> str:
    """Compute a 6-digit RFC 6238 TOTP code."""
    ts = int(time.time()) if for_time is None else int(for_time)
    counter = ts // step_seconds
    key = _normalize_b32(secret)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code_int:06d}"


def verify_totp_code(
    secret: str,
    code: str,
    *,
    window: int = 1,
    now_ts: int | None = None,
) -> bool:
    """Verify a 6-digit TOTP code across [-window, +window] 30-second steps."""
    cleaned = code.strip()
    if len(cleaned) != 6 or not cleaned.isdigit() or not secret:
        return False
    ts = int(time.time()) if now_ts is None else int(now_ts)
    matched = False
    for offset in range(-window, window + 1):
        expected = compute_totp(secret, for_time=ts + (offset * 30))
        if hmac.compare_digest(cleaned, expected):
            matched = True
    return matched


def has_fresh_step_up(
    session: AuthenticatedSession,
    *,
    max_age_seconds: int = DEFAULT_STEP_UP_MAX_AGE_SECONDS,
) -> bool:
    """Return True if the session has active MFA verified within max_age_seconds."""
    if not session.mfa_enabled or session.mfa_verified_at is None:
        return False
    age = (datetime.now(UTC) - session.mfa_verified_at).total_seconds()
    return 0 <= age <= max_age_seconds
