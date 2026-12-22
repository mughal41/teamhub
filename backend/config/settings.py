"""Django settings for TeamHub backend."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent.parent

DJANGO_ENV = os.environ.get("TEAMHUB_ENV", "development").lower()
_default_debug = "true" if DJANGO_ENV == "development" else "false"
DEBUG = os.environ.get("TEAMHUB_DEBUG", _default_debug).lower() == "true"

_dev_secret = "dev-only-insecure-teamhub-secret-key-do-not-use-in-prod"
_default_secret = _dev_secret if DJANGO_ENV in {"development", "test"} else ""
SECRET_KEY = os.environ.get("TEAMHUB_SECRET_KEY", _default_secret)
if not SECRET_KEY:
    raise RuntimeError("TEAMHUB_SECRET_KEY must be set outside development/test environments.")

ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get("TEAMHUB_ALLOWED_HOSTS", "127.0.0.1,localhost,testserver").split(",")
    if h.strip()
]

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "apps.platform",
    "apps.identity",
    "apps.tenancy",
    "apps.people",
    "apps.timekeeping",
    "apps.collaboration",
    "apps.hiring",
    "apps.reviews",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "config.middleware.RequestContextMiddleware",
    "apps.platform.csrf.SameOriginCsrfMiddleware",
]

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES: list[dict[str, object]] = []


def _parse_pg_dsn(dsn: str) -> dict[str, object]:
    parsed = urlparse(dsn)
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": parsed.path.lstrip("/") or "teamhub",
        "USER": parsed.username or "teamhub_owner",
        "PASSWORD": parsed.password or "",
        "HOST": parsed.hostname or "127.0.0.1",
        "PORT": str(parsed.port or 5432),
    }


DEFAULT_MIGRATION_DSN = os.environ.get(
    "TEAMHUB_MIGRATION_DATABASE_URL",
    "postgresql://teamhub_owner:teamhub_owner_dev@127.0.0.1:5433/teamhub",
)
RUNTIME_DATABASE_URL = os.environ.get(
    "TEAMHUB_DATABASE_URL",
    "postgresql://teamhub_app:teamhub_app_dev@127.0.0.1:5433/teamhub",
)

DATABASES = {
    "default": _parse_pg_dsn(DEFAULT_MIGRATION_DSN),
}

DB_POOL_MIN_SIZE = int(os.environ.get("TEAMHUB_DB_POOL_MIN", "2"))
DB_POOL_MAX_SIZE = int(os.environ.get("TEAMHUB_DB_POOL_MAX", "20"))
DB_CONNECT_TIMEOUT = float(os.environ.get("TEAMHUB_DB_CONNECT_TIMEOUT", "3.0"))

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = False
USE_TZ = True

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Proxy header forwarding only when explicitly enabled at ingress
if os.environ.get("TEAMHUB_TRUST_PROXY_HEADERS", "false").lower() == "true":
    USE_X_FORWARDED_HOST = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
_default_cookie_secure = "false" if DJANGO_ENV in {"development", "test"} else "true"
SESSION_COOKIE_SECURE = (
    os.environ.get("TEAMHUB_COOKIE_SECURE", _default_cookie_secure).lower() == "true"
)
CSRF_TRUSTED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "TEAMHUB_CSRF_TRUSTED_ORIGINS",
        "http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:8000,http://localhost:8000",
    ).split(",")
    if o.strip()
]
AUTH_RATE_LIMIT = int(os.environ.get("TEAMHUB_AUTH_RATE_LIMIT", "10"))
AUTH_RATE_WINDOW_SECONDS = int(os.environ.get("TEAMHUB_AUTH_RATE_WINDOW_SECONDS", "60"))

# Production demo/fixture controls must always be disabled
DEMO_MODE_ENABLED = (
    DJANGO_ENV in {"development", "test"}
    and os.environ.get("TEAMHUB_DEMO_MODE", "false").lower() == "true"
)
