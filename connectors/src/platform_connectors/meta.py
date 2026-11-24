"""Meta Graph API: Instagram Direct, Messenger, izohlar, Ads statistikasi, Conversions API.

Webhook: `X-Hub-Signature-256` (ilova siri bilan HMAC-SHA256) tekshiriladi; GET so'rov
(`hub.challenge`) — obunani tasdiqlash.
"""

from __future__ import annotations

import hashlib
import hmac
import json
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from platform_connectors import http
from platform_core.schemas.inbox import InboundComment, InboundMessage

GRAPH = "https://graph.facebook.com/v21.0"
PROVIDER = "meta"


def verify_signature(app_secret: str, body: bytes, header: str | None) -> bool:
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(app_secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))


def sign(app_secret: str, body: bytes) -> str:
    return "sha256=" + hmac.new(app_secret.encode(), body, hashlib.sha256).hexdigest()


def _auth(access_token: str) -> dict[str, str]:
    """Token so'rov manziliga emas, sarlavhaga qo'yiladi (manzil loglarga tushishi mumkin)."""
    return {"Authorization": f"Bearer {access_token}"}


def credentials(raw: str | None) -> dict[str, str]:
    """Meta/WhatsApp ulanish siri JSON: {"access_token": ..., "app_secret": ...}."""
    if not raw:
        return {}
    try:
        value = json.loads(raw)
    except ValueError:
        return {"access_token": raw}
    return {k: str(v) for k, v in value.items()} if isinstance(value, dict) else {}


def parse_messaging(payload: dict[str, Any]) -> list[tuple[str, InboundMessage]]:
    """`object: page | instagram` → [(sahifa yoki IG akkaunt ID, xabar)]."""
    if payload.get("object") not in {"page", "instagram"}:
        return []
    result: list[tuple[str, InboundMessage]] = []
    for entry in payload.get("entry") or []:
        account_id = str(entry.get("id", ""))
        for event in entry.get("messaging") or []:
            message = event.get("message") or {}
            sender = str((event.get("sender") or {}).get("id", ""))
            if not message or message.get("is_echo") or not sender or sender == account_id:
                continue
            referral = event.get("referral") or message.get("referral") or {}
            attachments = [
                {"type": a.get("type"), "url": (a.get("payload") or {}).get("url")}
                for a in message.get("attachments") or []
            ]
            timestamp = event.get("timestamp")
            result.append(
                (
                    account_id,
                    InboundMessage(
                        thread_id=sender,
                        sender_id=sender,
                        text=str(message.get("text") or ""),
                        attachments=attachments,
                        external_id=message.get("mid"),
                        sent_at=datetime.fromtimestamp(int(timestamp) / 1000, UTC)
                        if timestamp
                        else None,
                        referral={
                            k: referral.get(k)
                            for k in ("ref", "ad_id", "source")
                            if referral.get(k)
                        },
                    ),
                )
            )
    return result


def parse_comments(payload: dict[str, Any]) -> list[InboundComment]:
    if payload.get("object") not in {"page", "instagram"}:
        return []
    events: list[InboundComment] = []
    for entry in payload.get("entry") or []:
        account_id = str(entry.get("id", ""))
        for change in entry.get("changes") or []:
            if change.get("field") not in {"comments", "feed"}:
                continue
            value = change.get("value") or {}
            if value.get("item") not in (None, "comment") or value.get("verb") == "remove":
                continue
            sender = value.get("from") or {}
            comment_id = value.get("id") or value.get("comment_id")
            if not comment_id or str(sender.get("id")) == account_id:
                continue
            events.append(
                InboundComment(
                    account_id=account_id,
                    comment_id=str(comment_id),
                    media_id=str(
                        (value.get("media") or {}).get("id") or value.get("post_id") or ""
                    ),
                    sender_id=str(sender.get("id", "")),
                    sender_name=sender.get("username") or sender.get("name"),
                    text=str(value.get("text") or value.get("message") or ""),
                )
            )
    return events


async def send_message(access_token: str, recipient_id: str, text: str) -> str:
    response = await http.request(
        PROVIDER,
        "POST",
        f"{GRAPH}/me/messages",
        headers=_auth(access_token),
        json={
            "recipient": {"id": recipient_id},
            "message": {"text": text[:2000]},
            "messaging_type": "RESPONSE",
        },
    )
    body = http.ensure_ok(PROVIDER, response)
    return str(body.get("message_id", ""))


async def private_reply(access_token: str, comment_id: str, text: str) -> str:
    """Izohga Direct'da shaxsiy javob (Meta qoidasi: izohdan keyin 7 kun ichida, bir marta)."""
    response = await http.request(
        PROVIDER,
        "POST",
        f"{GRAPH}/me/messages",
        headers=_auth(access_token),
        json={"recipient": {"comment_id": comment_id}, "message": {"text": text[:2000]}},
    )
    body = http.ensure_ok(PROVIDER, response)
    return str(body.get("message_id", ""))


@dataclass(frozen=True, slots=True)
class AdSpendRow:
    campaign_id: str
    campaign_name: str
    day: date
    impressions: int
    clicks: int
    spend: Decimal
    currency: str
    leads: int


async def fetch_ad_insights(
    access_token: str, ad_account_id: str, since: date, until: date, currency: str = "USD"
) -> list[AdSpendRow]:
    """Kampaniya bo'yicha kunlik xarajat (Ads Insights API), sahifalash bilan."""
    url: str | None = f"{GRAPH}/act_{ad_account_id.removeprefix('act_')}/insights"
    params: dict[str, Any] | None = {
        "level": "campaign",
        "time_increment": 1,
        "fields": "campaign_id,campaign_name,impressions,clicks,spend,actions,date_start",
        "time_range": f'{{"since":"{since.isoformat()}","until":"{until.isoformat()}"}}',
        "limit": 500,
    }
    rows: list[AdSpendRow] = []
    while url:
        response = await http.request(
            PROVIDER, "GET", url, params=params, headers=_auth(access_token)
        )
        body = http.ensure_ok(PROVIDER, response)
        for item in body.get("data") or []:
            leads = sum(
                int(float(a.get("value", 0)))
                for a in item.get("actions") or []
                if a.get("action_type")
                in {"lead", "onsite_conversion.messaging_conversation_started_7d"}
            )
            rows.append(
                AdSpendRow(
                    campaign_id=str(item["campaign_id"]),
                    campaign_name=str(item.get("campaign_name", "")),
                    day=date.fromisoformat(item["date_start"]),
                    impressions=int(item.get("impressions", 0)),
                    clicks=int(item.get("clicks", 0)),
                    spend=Decimal(str(item.get("spend", "0"))),
                    currency=currency,
                    leads=leads,
                )
            )
        url = (body.get("paging") or {}).get("next")
        params = None
    return rows


def hash_identifier(value: str) -> str:
    """Conversions API: shaxsiy ma'lumot faqat SHA-256 xeshi ko'rinishida yuboriladi."""
    return hashlib.sha256(value.strip().lower().encode()).hexdigest()


async def send_conversion(
    access_token: str,
    pixel_id: str,
    *,
    event_name: str,
    event_id: str,
    event_time: datetime,
    phone: str | None,
    email: str | None,
    value: Decimal | None,
    currency: str,
    click_id: str | None = None,
    test_code: str | None = None,
) -> None:
    user_data: dict[str, Any] = {}
    if phone:
        user_data["ph"] = [hash_identifier(phone.lstrip("+"))]
    if email:
        user_data["em"] = [hash_identifier(email)]
    if click_id:
        user_data["fbc"] = click_id
    event: dict[str, Any] = {
        "event_name": event_name,
        "event_time": int(event_time.timestamp()),
        "event_id": event_id,
        "action_source": "system_generated",
        "user_data": user_data,
    }
    if value is not None:
        event["custom_data"] = {"value": float(value), "currency": currency}
    body: dict[str, Any] = {"data": [event]}
    if test_code:
        body["test_event_code"] = test_code
    response = await http.request(
        PROVIDER,
        "POST",
        f"{GRAPH}/{pixel_id}/events",
        headers=_auth(access_token),
        json=body,
    )
    http.ensure_ok(PROVIDER, response)


@dataclass(frozen=True, slots=True)
class MediaInsight:
    media_id: str
    caption: str
    media_type: str
    permalink: str
    published_at: datetime | None
    views: int
    reach: int
    likes: int
    comments: int
    shares: int
    saves: int


async def fetch_media_insights(
    access_token: str, ig_user_id: str, limit: int = 50
) -> list[MediaInsight]:
    """Instagram postlari/reels va ularning statistikasi (Graph API: media + insights)."""
    response = await http.request(
        PROVIDER,
        "GET",
        f"{GRAPH}/{ig_user_id}/media",
        params={
            "fields": "id,caption,media_type,permalink,timestamp,like_count,comments_count",
            "limit": limit,
        },
        headers=_auth(access_token),
    )
    body = http.ensure_ok(PROVIDER, response)
    result: list[MediaInsight] = []
    for item in body.get("data") or []:
        metrics: dict[str, int] = {}
        insights = await http.request(
            PROVIDER,
            "GET",
            f"{GRAPH}/{item['id']}/insights",
            params={"metric": "reach,views,saved,shares"},
            headers=_auth(access_token),
        )
        if insights.status_code < 400:
            for metric in insights.json().get("data") or []:
                values = metric.get("values") or [{}]
                metrics[str(metric.get("name"))] = int(values[0].get("value", 0) or 0)
        timestamp = item.get("timestamp")
        result.append(
            MediaInsight(
                media_id=str(item["id"]),
                caption=str(item.get("caption") or ""),
                media_type=str(item.get("media_type") or ""),
                permalink=str(item.get("permalink") or ""),
                published_at=datetime.fromisoformat(timestamp.replace("+0000", "+00:00"))
                if timestamp
                else None,
                views=metrics.get("views", 0),
                reach=metrics.get("reach", 0),
                likes=int(item.get("like_count", 0) or 0),
                comments=int(item.get("comments_count", 0) or 0),
                shares=metrics.get("shares", 0),
                saves=metrics.get("saved", 0),
            )
        )
    return result
