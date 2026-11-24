"""Email (SMTP) — outbound xatlar uchun. Sir (parol) argument sifatida keladi, logga chiqmaydi.

Ulanish sozlamasi (`integrations.settings`): host, port, username, from_address, starttls.
"""

from __future__ import annotations

import asyncio
import smtplib
import ssl
from collections.abc import Callable
from email.message import EmailMessage
from typing import Any

from platform_connectors.http import ConnectorError

PROVIDER = "smtp"
Sender = Callable[[dict[str, Any], str, EmailMessage], None]


def _smtp_send(config: dict[str, Any], password: str, message: EmailMessage) -> None:
    host = str(config["host"])
    port = int(config.get("port", 587))
    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=context, timeout=20) as smtp:
            smtp.login(str(config.get("username", "")), password)
            smtp.send_message(message)
        return
    with smtplib.SMTP(host, port, timeout=20) as smtp:
        if config.get("starttls", True):
            smtp.starttls(context=context)
        if config.get("username"):
            smtp.login(str(config["username"]), password)
        smtp.send_message(message)


_sender: Sender = _smtp_send


def set_sender(sender: Sender | None) -> None:
    """Testlar uchun: haqiqiy SMTP o'rniga."""
    global _sender
    _sender = sender or _smtp_send


async def send(
    config: dict[str, Any],
    password: str,
    *,
    to: str,
    subject: str,
    body: str,
    unsubscribe_url: str | None = None,
) -> None:
    message = EmailMessage()
    message["From"] = str(config.get("from_address", config.get("username", "")))
    message["To"] = to
    message["Subject"] = subject[:200]
    if unsubscribe_url:
        message["List-Unsubscribe"] = f"<{unsubscribe_url}>"
        message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    message.set_content(body)
    try:
        await asyncio.to_thread(_sender, config, password, message)
    except (smtplib.SMTPException, OSError) as exc:
        raise ConnectorError(PROVIDER, type(exc).__name__) from exc
