"""Async health and platform HTTP handlers."""

from __future__ import annotations

from django.http import HttpRequest, HttpResponse, JsonResponse

from apps.platform.db import check_db_readiness


async def liveness_view(request: HttpRequest) -> HttpResponse:
    """Report process liveness without performing dependency I/O."""
    if request.method != "GET":
        request_id = getattr(request, "request_id", "")
        return JsonResponse(
            {
                "code": "method_not_allowed",
                "message": "Method not allowed.",
                "field_errors": {},
                "request_id": request_id,
            },
            status=405,
        )
    response = JsonResponse({"status": "ok"}, status=200)
    response["Cache-Control"] = "no-store"
    return response


async def readiness_view(request: HttpRequest) -> HttpResponse:
    """Report service readiness with bounded PostgreSQL check."""
    if request.method != "GET":
        request_id = getattr(request, "request_id", "")
        return JsonResponse(
            {
                "code": "method_not_allowed",
                "message": "Method not allowed.",
                "field_errors": {},
                "request_id": request_id,
            },
            status=405,
        )

    db_ok = await check_db_readiness()
    status_code = 200 if db_ok else 503
    payload = {
        "status": "ready" if db_ok else "not_ready",
        "checks": {"postgres": "ok" if db_ok else "unavailable"},
    }
    response = JsonResponse(payload, status=status_code)
    response["Cache-Control"] = "no-store"
    return response
