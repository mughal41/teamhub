"""Async email delivery adapter for Mailpit SMTP or deterministic test transport."""

from __future__ import annotations

import asyncio
import os


class EmailDeliveryError(RuntimeError):
    """Raised when an SMTP/provider delivery attempt fails."""


_MEMORY_OUTBOX: list[dict[str, str]] = []
_MEMORY_FAIL_RECIPIENTS: set[str] = set()


def reset_memory_email_state() -> None:
    """Clear recorded memory emails and simulated failures between tests."""
    _MEMORY_OUTBOX.clear()
    _MEMORY_FAIL_RECIPIENTS.clear()


def set_memory_email_failure(recipient: str, should_fail: bool = True) -> None:
    """Configure simulated delivery failure for retry/dead-letter tests."""
    norm = recipient.strip().lower()
    if should_fail:
        _MEMORY_FAIL_RECIPIENTS.add(norm)
    else:
        _MEMORY_FAIL_RECIPIENTS.discard(norm)


def get_memory_sent_emails() -> list[dict[str, str]]:
    """Return recorded memory emails sent in test backend mode."""
    return list(_MEMORY_OUTBOX)


async def send_notification_email(
    *,
    to_email: str,
    subject: str,
    body_text: str,
) -> None:
    """Deliver a minimal-metadata notification email asynchronously."""
    backend = os.environ.get("TEAMHUB_EMAIL_BACKEND", "memory").lower()
    if backend == "memory":
        if to_email.strip().lower() in _MEMORY_FAIL_RECIPIENTS:
            raise EmailDeliveryError("Simulated SMTP transient failure.")
        _MEMORY_OUTBOX.append({"to": to_email, "subject": subject, "body": body_text})
        return

    host = os.environ.get("TEAMHUB_SMTP_HOST", "127.0.0.1")
    port = int(os.environ.get("TEAMHUB_SMTP_PORT", "1025"))
    sender = os.environ.get("TEAMHUB_SMTP_FROM", "noreply@teamhub.local")

    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(host, port), timeout=3.0
        )
    except OSError as exc:
        raise EmailDeliveryError(f"Unable to connect to SMTP server {host}:{port}.") from exc

    async def _expect_prefix(prefix: bytes) -> None:
        line = await asyncio.wait_for(reader.readline(), timeout=3.0)
        if not line.startswith(prefix):
            raise EmailDeliveryError(f"Unexpected SMTP response: {line.decode('utf-8', 'ignore')}")

    try:
        await _expect_prefix(b"220")
        for cmd, code in [
            (b"HELO teamhub.local\r\n", b"250"),
            (f"MAIL FROM:<{sender}>\r\n".encode(), b"250"),
            (f"RCPT TO:<{to_email}>\r\n".encode(), b"250"),
            (b"DATA\r\n", b"354"),
        ]:
            writer.write(cmd)
            await writer.drain()
            await _expect_prefix(code)

        msg = (
            f"From: {sender}\r\n"
            f"To: {to_email}\r\n"
            f"Subject: {subject}\r\n"
            f"Content-Type: text/plain; charset=utf-8\r\n\r\n"
            f"{body_text}\r\n.\r\n"
        ).encode()
        writer.write(msg)
        await writer.drain()
        await _expect_prefix(b"250")
        writer.write(b"QUIT\r\n")
        await writer.drain()
    finally:
        writer.close()
        await writer.wait_closed()
