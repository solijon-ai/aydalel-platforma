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

# Graph / Marketing API versiyasi — bitta joyda. v27.0: 2026-11-04 chiqqan (eng yangi);
# Meta har versiyani ~2 yil qo'llaydi (changelog: developers.facebook.com/docs/graph-api/changelog).
GRAPH_VERSION = "v27.0"
GRAPH = f"https://graph.facebook.com/{GRAPH_VERSION}"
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


# --- Instagram postlari / reels statistikasi (Graph API: IG Media + Insights) ---
#
# Metrikalar (v27.0, eskirganlari so'ralmaydi: `plays`, `clips_replays_count`,
# `ig_reels_aggregated_all_plays_count`, `impressions` — `views` bilan almashgan):
#   views                          — Instagram'dagi ko'rishlar (qayta ko'rishlar ham)
#   reach                          — noyob akkauntlar (taxminiy)
#   saved, shares                  — saqlash, ulashish
#   profile_visits                 — faqat FEED (oddiy post) uchun
#   ig_reels_avg_watch_time        — reelsni o'rtacha ko'rish vaqti, millisekund
#   ig_reels_video_view_total_time — jami ko'rish vaqti (qayta ko'rish bilan), millisekund
#   reels_skip_rate                — birinchi 3 soniyada o'tkazib yuborilgan ko'rishlar ulushi, %
# Hisoblanadigan: 3 s ushlab qolish = 100 − reels_skip_rate. "Oxirigacha ko'rish" API'da yo'q —
# o'rniga o'rtacha ko'rilgan ulush = o'rtacha ko'rish vaqti / video davomiyligi (davomiylik qo'lda).

_FEED_METRICS = ("views", "reach", "saved", "shares", "profile_visits")
_REELS_BASE = ("views", "reach", "saved", "shares")
_REELS_METRICS = (
    *_REELS_BASE,
    "ig_reels_avg_watch_time",
    "ig_reels_video_view_total_time",
    "reels_skip_rate",
)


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
    product_type: str = ""
    profile_visits: int = 0
    avg_watch_time_ms: int | None = None
    total_watch_time_ms: int | None = None
    skip_rate: Decimal | None = None

    @property
    def retention_3s(self) -> Decimal | None:
        """3 soniya ushlab qolish (%) = 100 − o'tkazib yuborish ulushi."""
        if self.skip_rate is None:
            return None
        return max(Decimal(0), Decimal(100) - self.skip_rate)


def parse_insights(body: dict[str, Any]) -> dict[str, Decimal]:
    """`{"data": [{"name": ..., "values": [{"value": ...}]}]}` → {metrika: qiymat}.

    `total_value` (breakdown bilan so'ralganda) ham qo'llanadi. Raqam bo'lmagan qiymat tashlanadi.
    """
    result: dict[str, Decimal] = {}
    for metric in body.get("data") or []:
        name = metric.get("name")
        if not name:
            continue
        raw: Any = None
        values = metric.get("values") or []
        if values and isinstance(values[0], dict):
            raw = values[0].get("value")
        if raw is None and isinstance(metric.get("total_value"), dict):
            raw = metric["total_value"].get("value")
        if isinstance(raw, bool) or not isinstance(raw, int | float | str):
            continue
        try:
            result[str(name)] = Decimal(str(raw))
        except ArithmeticError:
            continue
    return result


def media_insight_from(item: dict[str, Any], metrics: dict[str, Decimal]) -> MediaInsight:
    def count(name: str) -> int:
        return int(metrics.get(name, Decimal(0)))

    def optional(name: str) -> int | None:
        return int(metrics[name]) if name in metrics else None

    skip = metrics.get("reels_skip_rate")
    if skip is not None:
        skip = min(Decimal(100), max(Decimal(0), skip)).quantize(Decimal("0.01"))
    timestamp = item.get("timestamp")
    return MediaInsight(
        media_id=str(item["id"]),
        caption=str(item.get("caption") or ""),
        media_type=str(item.get("media_type") or ""),
        permalink=str(item.get("permalink") or ""),
        published_at=datetime.fromisoformat(timestamp.replace("+0000", "+00:00"))
        if timestamp
        else None,
        views=count("views"),
        reach=count("reach"),
        likes=int(item.get("like_count", 0) or 0),
        comments=int(item.get("comments_count", 0) or 0),
        shares=count("shares"),
        saves=count("saved"),
        product_type=str(item.get("media_product_type") or ""),
        profile_visits=count("profile_visits"),
        avg_watch_time_ms=optional("ig_reels_avg_watch_time"),
        total_watch_time_ms=optional("ig_reels_video_view_total_time"),
        skip_rate=skip,
    )


async def _media_metrics(access_token: str, media_id: str, names: tuple[str, ...]) -> Any:
    return await http.request(
        PROVIDER,
        "GET",
        f"{GRAPH}/{media_id}/insights",
        params={"metric": ",".join(names)},
        headers=_auth(access_token),
    )


async def fetch_media_insights(
    access_token: str, ig_user_id: str, limit: int = 50
) -> list[MediaInsight]:
    """Instagram postlari/reels va ularning statistikasi (Graph API: media + insights).

    Reels va oddiy post uchun metrikalar har xil (noto'g'ri tur uchun metrika so'ralsa Meta butun
    so'rovni rad etadi). "Ishlab chiqilmoqda" belgili reels metrikasi rad etilsa — asosiy
    metrikalar bilan qayta so'raladi.
    """
    response = await http.request(
        PROVIDER,
        "GET",
        f"{GRAPH}/{ig_user_id}/media",
        params={
            "fields": "id,caption,media_type,media_product_type,permalink,timestamp,"
            "like_count,comments_count",
            "limit": limit,
        },
        headers=_auth(access_token),
    )
    body = http.ensure_ok(PROVIDER, response)
    result: list[MediaInsight] = []
    for item in body.get("data") or []:
        media_id = str(item["id"])
        is_reel = str(item.get("media_product_type") or "").upper() == "REELS"
        names = _REELS_METRICS if is_reel else _FEED_METRICS
        insights = await _media_metrics(access_token, media_id, names)
        if insights.status_code == 400 and is_reel:
            insights = await _media_metrics(access_token, media_id, _REELS_BASE)
        metrics: dict[str, Decimal] = {}
        if insights.status_code < 400:
            try:
                metrics = parse_insights(insights.json())
            except ValueError:
                metrics = {}
        result.append(media_insight_from(item, metrics))
    return result


# --- Custom Audiences (7.16 "sotuv → marketing aylanmasi") ---
#
# Mijozlar ro'yxati faqat SHA-256 xesh ko'rinishida yuboriladi (Meta qoidasi bo'yicha
# normallashtirib): EMAIL — bo'shliqsiz, kichik harf; PHONE — faqat raqamlar, mamlakat kodi bilan,
# boshidagi nollarsiz. Bir so'rovda ≤ 10 000 qator; `session_id` — idempotentlik kaliti.

AUDIENCE_SCHEMA = ("EMAIL", "PHONE")
AUDIENCE_BATCH = 10_000
_ERR_SESSION_FINISHED = 1870159  # shu sessiya allaqachon tugagan — takror yuborish
_ERR_UPDATE_IN_PROGRESS = 1870145


def normalize_email(value: str | None) -> str | None:
    email = (value or "").strip().lower()
    return email if "@" in email else None


def normalize_phone(value: str | None) -> str | None:
    digits = "".join(ch for ch in (value or "") if ch.isdigit()).lstrip("0")
    return digits if len(digits) >= 8 else None


def audience_row(email: str | None, phone: str | None) -> list[str] | None:
    """[EMAIL_xesh, PHONE_xesh]; ikkalasi ham bo'lmasa — None (qator yuborilmaydi)."""
    e, p = normalize_email(email), normalize_phone(phone)
    if not e and not p:
        return None
    return [hash_identifier(e) if e else "", hash_identifier(p) if p else ""]


def session_id_for(key: str) -> int:
    """Barqaror 63-bitli musbat `session_id`: bir xil tarkib → bir xil sessiya (takror xavfsiz)."""
    return int(hashlib.sha256(key.encode()).hexdigest()[:16], 16) & ((1 << 63) - 1) or 1


def _error_subcode(response: Any) -> int | None:
    try:
        error = response.json().get("error") or {}
    except (ValueError, AttributeError):
        return None
    sub = error.get("error_subcode")
    return int(sub) if isinstance(sub, int | str) and str(sub).isdigit() else None


def _account_path(ad_account_id: str) -> str:
    return f"{GRAPH}/act_{ad_account_id.removeprefix('act_')}"


async def create_custom_audience(
    access_token: str, ad_account_id: str, *, name: str, description: str
) -> str:
    response = await http.request(
        PROVIDER,
        "POST",
        f"{_account_path(ad_account_id)}/customaudiences",
        headers=_auth(access_token),
        json={
            "name": name[:200],
            "subtype": "CUSTOM",
            "description": description[:500],
            "customer_file_source": "USER_PROVIDED_ONLY",
        },
    )
    body = http.ensure_ok(PROVIDER, response)
    if not body.get("id"):
        raise http.ConnectorError(PROVIDER, "no_audience_id")
    return str(body["id"])


async def create_lookalike(
    access_token: str,
    ad_account_id: str,
    *,
    origin_audience_id: str,
    name: str,
    country: str,
    ratio: Decimal,
) -> str:
    response = await http.request(
        PROVIDER,
        "POST",
        f"{_account_path(ad_account_id)}/customaudiences",
        headers=_auth(access_token),
        json={
            "name": name[:200],
            "subtype": "LOOKALIKE",
            "origin_audience_id": origin_audience_id,
            "lookalike_spec": json.dumps({"country": country.upper(), "ratio": float(ratio)}),
        },
    )
    body = http.ensure_ok(PROVIDER, response)
    if not body.get("id"):
        raise http.ConnectorError(PROVIDER, "no_audience_id")
    return str(body["id"])


async def upload_audience(
    access_token: str,
    audience_id: str,
    rows: list[list[str]],
    *,
    session_id: int,
    replace: bool,
) -> int:
    """Auditoriya a'zolarini yuklash. `replace=True` — `/usersreplace` (eski a'zolar o'chadi,
    o'qitish bosqichi qayta boshlanmaydi); yangi auditoriya uchun — `/users`.

    Bir xil `session_id` bilan takror yuborish xavfsiz: Meta "sessiya tugagan" desa — muvaffaqiyat.
    Qaytaradi: Meta qabul qilgan qatorlar soni.
    """
    endpoint = "usersreplace" if replace else "users"
    batches = [rows[i : i + AUDIENCE_BATCH] for i in range(0, len(rows), AUDIENCE_BATCH)] or [[]]
    received = 0
    for seq, batch in enumerate(batches, start=1):
        response = await http.request(
            PROVIDER,
            "POST",
            f"{GRAPH}/{audience_id}/{endpoint}",
            headers=_auth(access_token),
            json={
                "payload": {"schema": list(AUDIENCE_SCHEMA), "data": batch},
                "session": {
                    "session_id": session_id,
                    "batch_seq": seq,
                    "last_batch_flag": seq == len(batches),
                    "estimated_num_total": len(rows),
                },
            },
            attempts=4,
            base_delay=2.0,
        )
        if response.status_code >= 400:
            subcode = _error_subcode(response)
            if subcode == _ERR_SESSION_FINISHED:
                return len(rows)
            if subcode == _ERR_UPDATE_IN_PROGRESS:
                raise http.ConnectorError(PROVIDER, "audience_busy", response.status_code)
        body = http.ensure_ok(PROVIDER, response)
        received += int(body.get("num_received", len(batch)) or 0)
    return received


async def delete_audience(access_token: str, audience_id: str) -> None:
    """Bo'sh qolgan auditoriya (masalan, hamma rozilikni qaytarib oldi) Meta'dan o'chiriladi."""
    response = await http.request(
        PROVIDER, "DELETE", f"{GRAPH}/{audience_id}", headers=_auth(access_token)
    )
    if response.status_code == 404:
        return
    http.ensure_ok(PROVIDER, response)
