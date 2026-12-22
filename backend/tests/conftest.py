"""Shared pytest fixtures for TeamHub backend tests."""

from __future__ import annotations

import psycopg
import pytest
from django.conf import settings


@pytest.fixture(autouse=True)
def _reset_loopback_auth_rate_limits() -> None:
    """Clear shared loopback rate-limit buckets before each test for isolation."""
    with psycopg.connect(settings.RUNTIME_DATABASE_URL) as conn:
        with conn.transaction():
            conn.execute(
                "DELETE FROM platform_rate_limit_bucket "
                "WHERE bucket_key LIKE 'auth:%:ip:127.0.0.1' "
                "OR bucket_key LIKE 'auth:%:ip:unknown'"
            )
