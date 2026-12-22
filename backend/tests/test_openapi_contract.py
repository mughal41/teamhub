"""Contract check ensuring every Django /api/v1 URL is documented in backend/openapi/v1.yaml."""

from __future__ import annotations

import re
from pathlib import Path

import yaml
from django.urls import URLPattern, get_resolver

_PARAM_RE = re.compile(r"<(?:[a-z_]+:)?([a-zA-Z0-9_]+)>")


def _django_route_to_openapi(route: str) -> str:
    stripped = route.removeprefix("api/v1")
    normalized = _PARAM_RE.sub(r"{\1}", stripped)
    return normalized if normalized.startswith("/") else f"/{normalized}"


def test_openapi_inventory_matches_django_urls() -> None:
    """Every registered /api/v1 route must appear in backend/openapi/v1.yaml."""
    spec_path = Path(__file__).resolve().parent.parent / "openapi" / "v1.yaml"
    spec = yaml.safe_load(spec_path.read_text(encoding="utf-8"))
    spec_paths = set(spec.get("paths", {}).keys())

    resolver = get_resolver()
    django_paths: set[str] = set()
    for pattern in resolver.url_patterns:
        if isinstance(pattern, URLPattern):
            raw_route = str(pattern.pattern)
            if raw_route.startswith("api/v1/"):
                django_paths.add(_django_route_to_openapi(raw_route))

    missing = sorted(django_paths - spec_paths)
    extra = sorted(spec_paths - django_paths)
    assert not missing, f"Routes missing from OpenAPI v1.yaml: {missing}"
    assert not extra, f"OpenAPI routes not registered in Django urls: {extra}"
