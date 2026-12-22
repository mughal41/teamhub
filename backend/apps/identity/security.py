"""Cryptographic token helpers and bounded off-loop password hashing."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import secrets

from django.contrib.auth.hashers import check_password, make_password

# Bound concurrent CPU-intensive password hashing off the ASGI event loop.
_HASH_SEMAPHORE = asyncio.Semaphore(4)

# Constant dummy hash for timing-safe login rejection on unknown emails.
_DUMMY_PASSWORD_HASH = make_password("teamhub-dummy-timing-guard-value")


def generate_opaque_token() -> str:
    """Generate a high-entropy URL-safe opaque token."""
    return secrets.token_urlsafe(32)


def hash_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest for storing session/one-time tokens at rest."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    """Compare two strings in constant time."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


async def hash_password(raw_password: str) -> str:
    """Hash a password off the event loop with bounded concurrency."""
    async with _HASH_SEMAPHORE:
        return await asyncio.to_thread(make_password, raw_password)


async def verify_password(raw_password: str, encoded_hash: str | None) -> bool:
    """Verify a password against a stored Django hash off the event loop."""
    target = encoded_hash or _DUMMY_PASSWORD_HASH
    async with _HASH_SEMAPHORE:
        matched = await asyncio.to_thread(check_password, raw_password, target)
    return bool(encoded_hash) and matched
