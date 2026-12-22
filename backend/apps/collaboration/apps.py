"""Django app configuration for TeamHub Collaboration."""

from __future__ import annotations

from django.apps import AppConfig


class CollaborationConfig(AppConfig):
    """Configuration for tasks, calendar, inbox, and notifications."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.collaboration"
