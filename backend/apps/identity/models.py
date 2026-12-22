"""Migration models for global identity and server-managed sessions."""

from __future__ import annotations

import uuid

from django.db import models


class User(models.Model):
    """Global user identity, separate from tenant memberships."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(max_length=320)
    full_name = models.CharField(max_length=200)
    password_hash = models.CharField(max_length=255)
    is_active = models.BooleanField(default=True)
    mfa_enabled = models.BooleanField(default=False)
    mfa_secret = models.CharField(max_length=128, blank=True, default="")
    last_org_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "identity_user"


class Session(models.Model):
    """Server-managed opaque session stored by token hash."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(User, on_delete=models.CASCADE, db_column="user_id")
    token_hash = models.CharField(max_length=64, unique=True)
    active_org_id = models.UUIDField(null=True, blank=True)
    mfa_verified_at = models.DateTimeField(null=True, blank=True)
    ip_address = models.CharField(max_length=64, blank=True, default="")
    user_agent = models.CharField(max_length=256, blank=True, default="")
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    last_seen_at = models.DateTimeField(auto_now_add=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "identity_session"
        indexes = [
            models.Index(fields=["user", "revoked_at"], name="idx_session_user_revoked"),
        ]


class IdentityToken(models.Model):
    """Hashed single-use token for invitations and password resets."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    purpose = models.CharField(max_length=32)
    token_hash = models.CharField(max_length=64, unique=True)
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, null=True, blank=True, db_column="user_id"
    )
    invite_id = models.UUIDField(null=True, blank=True)
    email = models.EmailField(max_length=320)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "identity_token"
        indexes = [
            models.Index(fields=["purpose", "email"], name="idx_id_token_purpose_email"),
        ]
