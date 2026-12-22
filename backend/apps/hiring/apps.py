"""AppConfig for hiring domain."""

from __future__ import annotations

from django.apps import AppConfig


class HiringConfig(AppConfig):
    """Django AppConfig for hiring domain models and migrations."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.hiring"
