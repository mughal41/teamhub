"""AppConfig for reviews domain."""

from __future__ import annotations

from django.apps import AppConfig


class ReviewsConfig(AppConfig):
    """Django AppConfig for performance reviews domain models and migrations."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.reviews"
