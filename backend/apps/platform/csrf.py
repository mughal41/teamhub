"""Async same-origin CSRF protection middleware and token helpers."""

from __future__ import annotations

import hmac
import secrets
from collections.abc import Awaitable, Callable
from urllib.parse import urlparse

from asgiref.sync import iscoroutinefunction, markcoroutinefunction
from django.conf import settings
from django.http import HttpRequest, HttpResponse

from apps.platform.http import error_response

CSRF_COOKIE_NAME = "teamhub_csrf"
CSRF_HEADER_NAME = "X-CSRFToken"
_SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS", "TRACE"})


def issue_csrf_token(response: HttpResponse, request: HttpRequest) -> str:
    """Set or preserve the double-submit CSRF cookie."""
    existing = request.COOKIES.get(CSRF_COOKIE_NAME, "").strip()
    token = existing if len(existing) >= 16 else secrets.token_urlsafe(32)
    is_secure = bool(getattr(settings, "SESSION_COOKIE_SECURE", False)) or request.is_secure()
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=token,
        httponly=False,
        secure=is_secure,
        samesite="Lax",
        path="/",
    )
    return token


def _is_trusted_origin(origin_value: str, request: HttpRequest) -> bool:
    parsed = urlparse(origin_value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        return False

    origin_base = f"{parsed.scheme}://{parsed.netloc}".lower()
    trusted = {o.lower() for o in getattr(settings, "CSRF_TRUSTED_ORIGINS", [])}
    if origin_base in trusted:
        return True

    req_host = (request.get_host() or "").lower()
    if not req_host:
        return False
    expected_scheme = "https" if request.is_secure() else "http"
    return parsed.netloc.lower() == req_host and parsed.scheme.lower() == expected_scheme


class SameOriginCsrfMiddleware:
    """Enforce same-origin headers and double-submit CSRF token on unsafe requests."""

    async_capable = True
    sync_capable = False

    def __init__(self, get_response: Callable[[HttpRequest], Awaitable[HttpResponse]]) -> None:
        self.get_response = get_response
        if iscoroutinefunction(self.get_response):
            markcoroutinefunction(self)

    async def __call__(self, request: HttpRequest) -> HttpResponse:
        if request.method in _SAFE_METHODS:
            return await self.get_response(request)

        # Authenticated out-of-band scanner callback without browser cookies skips browser CSRF.
        if (
            request.path.endswith("/scan-result")
            and bool(request.headers.get("X-Scanner-Secret"))
            and not request.COOKIES.get("teamhub_session")
        ):
            return await self.get_response(request)

        sec_fetch_site = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if sec_fetch_site == "cross-site":
            return error_response(
                request,
                status=403,
                code="csrf_cross_site",
                message="Cross-site state-changing requests are forbidden.",
            )

        origin = (request.headers.get("Origin") or "").strip()
        if origin and not _is_trusted_origin(origin, request):
            return error_response(
                request,
                status=403,
                code="csrf_origin_mismatch",
                message="Request origin is not trusted.",
            )

        if not origin:
            referer = (request.headers.get("Referer") or "").strip()
            if referer and not _is_trusted_origin(referer, request):
                return error_response(
                    request,
                    status=403,
                    code="csrf_origin_mismatch",
                    message="Request referer is not trusted.",
                )

        cookie_token = request.COOKIES.get(CSRF_COOKIE_NAME, "").strip()
        header_token = (request.headers.get(CSRF_HEADER_NAME) or "").strip()
        if (
            not cookie_token
            or not header_token
            or not hmac.compare_digest(cookie_token, header_token)
        ):
            return error_response(
                request,
                status=403,
                code="csrf_token_invalid",
                message="CSRF token missing or invalid.",
            )

        return await self.get_response(request)
