"""PostgreSQL constraints for identity_user."""

from __future__ import annotations

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("identity", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            sql=(
                "CREATE UNIQUE INDEX identity_user_email_lower_uq "
                "ON identity_user (LOWER(email));"
            ),
            reverse_sql="DROP INDEX IF EXISTS identity_user_email_lower_uq;",
        ),
    ]
