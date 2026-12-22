"""Django app configuration for TeamHub People domain."""

from __future__ import annotations

from django.apps import AppConfig


class PeopleConfig(AppConfig):
    """Configuration for people, profiles, documents, and onboarding."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.people"
