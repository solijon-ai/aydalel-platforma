"""So'rov manbasi (CLAUDE.md 6, 7.8): UTM, click ID, QR kod, bot start parametri, telefon.

Barcha tegishlar saqlanadi; bitimga biriktiriladigan manba — tenant qoidasi bo'yicha
(standart: oxirgi to'g'ridan-to'g'ri bo'lmagan tegish — `last_non_direct`; yoki
`first_touch`, `last_touch`).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlparse
from uuid import UUID

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models.ads import AdCampaign, Touchpoint
from platform_core.models.crm import LeadSource
from platform_core.schemas.ads import Attribution
from platform_core.services import settings

# Yo'naltiruvchi sayt → kanal kodi (shablon manbalari shu kodlar bilan).
_REFERRERS = {
    "instagram.com": "instagram",
    "l.instagram.com": "instagram",
    "facebook.com": "facebook",
    "l.facebook.com": "facebook",
    "m.facebook.com": "facebook",
    "t.me": "telegram",
    "telegram.org": "telegram",
    "google.": "google",
    "yandex.": "google",
    "youtube.com": "google",
    "linkedin.com": "linkedin",
}
_CLICK_IDS = (("gclid", "google"), ("fbclid", "facebook"), ("ttclid", "tiktok"))

# Saytdagi "Telegram bot" tugmasi: `t.me/<bot>?start=site-<sahifa>[-<visitor_id>]` (64 belgigacha).
SITE_START_PREFIX = "site-"
SITE_SOURCE = "site"
_SITE_START = re.compile(r"^site-([a-z0-9]{1,16})(?:-([A-Za-z0-9_-]{8,40}))?$")


@dataclass(frozen=True)
class SiteStart:
    """Botga saytdan kelgan: qaysi sahifadan va qaysi brauzerdan (anonim tashriflarni bog'lash)."""

    page: str
    visitor_id: str | None


def parse_site_start(payload: str | None) -> SiteStart | None:
    match = _SITE_START.match(payload or "")
    if match is None:
        return None
    return SiteStart(page=match.group(1), visitor_id=match.group(2))


def site_start_attribution(start: SiteStart) -> Attribution:
    """Manba — sayt; kanal — bot (UTM: site / telegram_bot / sahifa)."""
    return Attribution(
        source_code=SITE_SOURCE,
        utm_source=SITE_SOURCE,
        utm_medium="telegram_bot",
        utm_campaign=start.page,
        visitor_id=start.visitor_id,
    )


def _channel_from_referrer(referrer: str | None) -> str | None:
    if not referrer:
        return None
    host = urlparse(referrer).netloc.lower().removeprefix("www.")
    for fragment, channel in _REFERRERS.items():
        if host == fragment or host.startswith(fragment) or host.endswith("." + fragment):
            return channel
    return None


async def _source_by_code(session: AsyncSession, tenant_id: UUID, code: str) -> UUID | None:
    source_id: UUID | None = await session.scalar(
        select(LeadSource.id).where(
            LeadSource.tenant_id == tenant_id,
            LeadSource.code == code,
            LeadSource.deleted_at.is_(None),
        )
    )
    return source_id


async def _campaign_for(
    session: AsyncSession, tenant_id: UUID, utm_campaign: str | None
) -> AdCampaign | None:
    if not utm_campaign:
        return None
    campaign: AdCampaign | None = (
        await session.scalars(
            select(AdCampaign).where(
                AdCampaign.tenant_id == tenant_id,
                AdCampaign.deleted_at.is_(None),
                or_(
                    AdCampaign.utm_campaign == utm_campaign,
                    AdCampaign.external_id == utm_campaign,
                ),
            )
        )
    ).first()
    return campaign


async def record(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    attribution: Attribution,
    channel: str = "site",
    contact_id: UUID | None = None,
    deal_id: UUID | None = None,
    occurred_at: datetime | None = None,
) -> Touchpoint:
    """Tegishni yozadi va uning manbasini aniqlaydi."""
    source_id: UUID | None = None
    campaign = await _campaign_for(session, tenant_id, attribution.utm_campaign)
    click_kind, click_id = next(
        (
            (kind, getattr(attribution, kind))
            for kind, _ in _CLICK_IDS
            if getattr(attribution, kind)
        ),
        (None, None),
    )
    if attribution.source_code:
        source_id = await _source_by_code(session, tenant_id, attribution.source_code)
    if source_id is None and campaign is not None:
        source_id = campaign.source_id
    if source_id is None and attribution.utm_campaign:
        source_id = await session.scalar(
            select(LeadSource.id).where(
                LeadSource.tenant_id == tenant_id,
                LeadSource.utm_campaign == attribution.utm_campaign,
                LeadSource.deleted_at.is_(None),
            )
        )
    guessed = (
        (attribution.utm_source or "").lower()
        or dict(_CLICK_IDS).get(click_kind or "")
        or _channel_from_referrer(attribution.referrer)
    )
    if source_id is None and guessed:
        source_id = await session.scalar(
            select(LeadSource.id).where(
                LeadSource.tenant_id == tenant_id,
                LeadSource.deleted_at.is_(None),
                or_(LeadSource.code == guessed, LeadSource.utm_source == guessed),
            )
        )
    is_direct = not any(
        (
            attribution.source_code,
            attribution.utm_source,
            attribution.utm_campaign,
            click_id,
            guessed,
        )
    )
    if source_id is None:
        source_id = await _source_by_code(session, tenant_id, channel)
    touch = Touchpoint(
        tenant_id=tenant_id,
        contact_id=contact_id,
        deal_id=deal_id,
        source_id=source_id,
        ad_campaign_id=campaign.id if campaign else None,
        visitor_id=attribution.visitor_id,
        channel=(guessed or channel)[:40],
        utm_source=attribution.utm_source,
        utm_medium=attribution.utm_medium,
        utm_campaign=attribution.utm_campaign,
        utm_content=attribution.utm_content,
        utm_term=attribution.utm_term,
        click_id_kind=click_kind,
        click_id=click_id,
        landing_url=(attribution.landing_url or "")[:2000] or None,
        referrer=(attribution.referrer or "")[:2000] or None,
        is_direct=is_direct,
        occurred_at=occurred_at or datetime.now(UTC),
    )
    session.add(touch)
    await session.flush()
    return touch


async def link_visitor(
    session: AsyncSession, tenant_id: UUID, visitor_id: str | None, contact_id: UUID
) -> None:
    """Forma to'ldirilgach: shu brauzerning oldingi anonim tashriflari mijozga bog'lanadi."""
    if not visitor_id:
        return
    await session.execute(
        update(Touchpoint)
        .where(
            Touchpoint.tenant_id == tenant_id,
            Touchpoint.visitor_id == visitor_id,
            Touchpoint.contact_id.is_(None),
        )
        .values(contact_id=contact_id)
    )


async def choose_source(
    session: AsyncSession, tenant_id: UUID, contact_id: UUID
) -> tuple[UUID | None, Touchpoint | None]:
    """Tenant qoidasi bo'yicha bitim manbasi va hal qiluvchi tegish."""
    rule = str(await settings.get_value(session, tenant_id, "attribution"))
    touches = (
        await session.scalars(
            select(Touchpoint)
            .where(Touchpoint.tenant_id == tenant_id, Touchpoint.contact_id == contact_id)
            .order_by(Touchpoint.occurred_at, Touchpoint.id)
        )
    ).all()
    if not touches:
        return None, None
    chosen: Touchpoint
    if rule == "first_touch":
        chosen = touches[0]
    elif rule == "last_touch":
        chosen = touches[-1]
    else:
        non_direct = [t for t in touches if not t.is_direct]
        chosen = non_direct[-1] if non_direct else touches[-1]
    return chosen.source_id, chosen


def click_id_for(touch: Touchpoint | None, kind: str) -> str | None:
    if touch is not None and touch.click_id_kind == kind:
        return touch.click_id
    return None


def summary(touch: Touchpoint) -> dict[str, Any]:
    return {
        "channel": touch.channel,
        "utm_source": touch.utm_source,
        "utm_campaign": touch.utm_campaign,
        "click_id_kind": touch.click_id_kind,
        "is_direct": touch.is_direct,
        "occurred_at": touch.occurred_at.isoformat(),
    }
