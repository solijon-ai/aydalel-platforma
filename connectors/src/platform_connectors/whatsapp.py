"""WhatsApp Business Platform (Cloud API). Webhook imzosi — Meta bilan bir xil.

24 soatlik oynadan tashqarida faqat tasdiqlangan shablon xabarlar yuboriladi.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from platform_connectors import http
from platform_core.schemas.inbox import InboundMessage

GRAPH = "https://graph.facebook.com/v21.0"
PROVIDER = "whatsapp"


def parse_webhook(payload: dict[str, Any]) -> list[tuple[str, InboundMessage]]:
    """→ [(phone_number_id, xabar)]."""
    if payload.get("object") != "whatsapp_business_account":
        return []
    result: list[tuple[str, InboundMessage]] = []
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            phone_number_id = str((value.get("metadata") or {}).get("phone_number_id", ""))
            names = {
                c.get("wa_id"): (c.get("profile") or {}).get("name")
                for c in value.get("contacts") or []
            }
            for message in value.get("messages") or []:
                sender = str(message.get("from", ""))
                if not sender:
                    continue
                text = ""
                if message.get("type") == "text":
                    text = str((message.get("text") or {}).get("body", ""))
                elif message.get("type") == "button":
                    text = str((message.get("button") or {}).get("text", ""))
                attachments = [
                    {"type": kind, "id": (message.get(kind) or {}).get("id")}
                    for kind in ("image", "document", "audio", "video")
                    if message.get(kind)
                ]
                referral = message.get("referral") or {}
                result.append(
                    (
                        phone_number_id,
                        InboundMessage(
                            thread_id=sender,
                            sender_id=sender,
                            sender_name=names.get(sender),
                            phone="+" + sender.lstrip("+"),
                            text=text,
                            attachments=attachments,
                            external_id=message.get("id"),
                            sent_at=datetime.fromtimestamp(int(message["timestamp"]), UTC)
                            if message.get("timestamp")
                            else None,
                            referral={
                                k: referral.get(k)
                                for k in ("source_id", "source_type", "ctwa_clid")
                                if referral.get(k)
                            },
                        ),
                    )
                )
    return result


async def send_text(access_token: str, phone_number_id: str, to: str, text: str) -> str:
    response = await http.request(
        PROVIDER,
        "POST",
        f"{GRAPH}/{phone_number_id}/messages",
        headers={"Authorization": f"Bearer {access_token}"},
        json={
            "messaging_product": "whatsapp",
            "to": to.lstrip("+"),
            "type": "text",
            "text": {"body": text[:4096]},
        },
    )
    body = http.ensure_ok(PROVIDER, response)
    messages = body.get("messages") or [{}]
    return str(messages[0].get("id", ""))
