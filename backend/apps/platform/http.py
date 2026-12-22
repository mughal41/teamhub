"""Shared HTTP parsing and error-envelope helpers."""

from __future__ import annotations

import json
import uuid

from django.http import HttpRequest, HttpResponse, JsonResponse
from pydantic import BaseModel, ValidationError


def get_request_id(request: HttpRequest) -> str:
    """Return correlation request_id attached by RequestContextMiddleware."""
    return str(getattr(request, "request_id", "") or "")


def error_response(
    request: HttpRequest,
    *,
    status: int,
    code: str,
    message: str,
    field_errors: dict[str, list[str]] | None = None,
) -> JsonResponse:
    """Return standard TeamHub error payload."""
    return JsonResponse(
        {
            "code": code,
            "message": message,
            "field_errors": field_errors or {},
            "request_id": get_request_id(request),
        },
        status=status,
    )


def parse_json_body[TModel: BaseModel](
    request: HttpRequest,
    model_cls: type[TModel],
) -> tuple[TModel | None, JsonResponse | None]:
    """Decode JSON request body and validate against a strict Pydantic model."""
    try:
        raw = request.body.decode("utf-8") if request.body else "{}"
        payload = json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, error_response(
            request,
            status=422,
            code="invalid_json",
            message="Request body must be valid JSON.",
        )

    if not isinstance(payload, dict):
        return None, error_response(
            request,
            status=422,
            code="invalid_payload",
            message="Request body must be a JSON object.",
        )

    try:
        return model_cls.model_validate(payload), None
    except ValidationError as exc:
        field_errors: dict[str, list[str]] = {}
        for err in exc.errors():
            loc = ".".join(str(part) for part in err.get("loc", ())) or "_root"
            field_errors.setdefault(loc, []).append(err.get("msg", "Invalid value."))
        return None, error_response(
            request,
            status=422,
            code="validation_error",
            message="Input validation failed.",
            field_errors=field_errors,
        )


def parse_uuid_param(
    request: HttpRequest, raw_value: str | None, field_name: str = "id"
) -> tuple[uuid.UUID | None, HttpResponse | None]:
    """Parse a UUID route or query parameter or return a 422 JSON error envelope."""
    if not raw_value:
        return None, error_response(
            request,
            status=422,
            code="validation_error",
            message=f"{field_name} is required.",
            field_errors={field_name: ["Required UUID value."]},
        )
    try:
        return uuid.UUID(str(raw_value).strip()), None
    except ValueError:
        return None, error_response(
            request,
            status=422,
            code="validation_error",
            message=f"Invalid UUID for {field_name}.",
            field_errors={field_name: ["Invalid UUID."]},
        )
