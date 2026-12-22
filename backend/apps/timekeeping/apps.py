"""Django app configuration for TeamHub Timekeeping."""

from __future__ import annotations

from django.apps import AppConfig


class TimekeepingConfig(AppConfig):
    """Configuration for shifts, attendance, corrections, and leave."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.timekeeping"
