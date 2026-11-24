"""Reklama akkauntlari, kampaniyalar va kunlik xarajat (CLAUDE.md 7.8).

Har bir kampaniyaga avtomatik so'rov manbasi (`lead_sources`) yaratiladi: kampaniyadan
kelgan bitim → shu manba → "qaysi reklama qancha foyda keltirdi".
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import ValidationFailed
from platform_core.models.ads import (
    AdAccount,
    AdCampaign,
    AdSpendDaily,
    SiteContent,
    SocialStatsDaily,
    Touchpoint,
)
from platform_core.models.crm import LeadSource
from platform_core.rbac import Principal
from platform_core.schemas.ads import (
    AdAccountIn,
    AdCampaignIn,
    AdSpendIn,
    SiteContentIn,
    SocialStatsIn,
)

_PLATFORM_CHANNEL = {
    "meta": "instagram",
    "google": "google",
    "tiktok": "tiktok",
    "telegram": "telegram",
}

AD_ACCOUNTS = resources.register(
    resources.ResourceSpec(
        key="ad-accounts",
        object_type="ad_account",
        model=AdAccount,
        fields=AdAccountIn,
        read="ads.read",
        manage="ads.manage",
        tag="ads",
        filters=("platform", "market", "active"),
        immutable=("platform", "external_id"),
    )
)


async def ensure_campaign_source(session: AsyncSession, campaign: AdCampaign) -> UUID:
    if campaign.source_id is not None:
        return campaign.source_id
    code = f"ad-{campaign.platform}-{campaign.external_id}".lower()[:63]
    source = await session.scalar(
        select(LeadSource).where(
            LeadSource.tenant_id == campaign.tenant_id,
            LeadSource.code == code,
            LeadSource.deleted_at.is_(None),
        )
    )
    if source is None:
        source = LeadSource(
            tenant_id=campaign.tenant_id,
            code="".join(c if c.isalnum() or c in "_.-" else "-" for c in code),
            name=campaign.name[:300],
            kind="campaign",
            channel=_PLATFORM_CHANNEL.get(campaign.platform, campaign.platform),
            utm_campaign=campaign.utm_campaign or campaign.external_id,
            market=campaign.market,
            ad_campaign_id=campaign.id,
        )
        session.add(source)
        await session.flush()
    campaign.source_id = source.id
    await session.flush()
    return source.id


async def _campaign_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: AdCampaign | None
) -> dict[str, Any]:
    if existing is None:
        account = await session.scalar(
            select(AdAccount).where(
                AdAccount.tenant_id == principal.tenant_id,
                AdAccount.id == data["ad_account_id"],
                AdAccount.deleted_at.is_(None),
            )
        )
        if account is None:
            raise ValidationFailed(
                "validation.invalid_reference", details={"field": "ad_account_id"}
            )
        data["platform"] = account.platform
        data["market"] = data.get("market") or account.market
        data["utm_campaign"] = data.get("utm_campaign") or data["external_id"]
    return data


async def _campaign_source(
    session: AsyncSession,
    principal: Principal,
    campaign: AdCampaign,
    changes: dict[str, Any],
    created: bool,
) -> None:
    if created:
        await ensure_campaign_source(session, campaign)


AD_CAMPAIGNS = resources.register(
    resources.ResourceSpec(
        key="ad-campaigns",
        object_type="ad_campaign",
        model=AdCampaign,
        fields=AdCampaignIn,
        read="ads.read",
        manage="ads.manage",
        tag="ads",
        search=("name", "utm_campaign", "external_id"),
        filters=("ad_account_id", "platform", "status", "market"),
        readonly={"platform": str, "source_id": UUID},
        immutable=("ad_account_id", "external_id"),
        before_save=_campaign_defaults,
        after_save=_campaign_source,
    )
)

AD_SPEND = resources.register(
    resources.ResourceSpec(
        key="ad-spend",
        object_type="ad_spend",
        model=AdSpendDaily,
        fields=AdSpendIn,
        read="ads.read",
        manage="ads.manage",
        tag="ads",
        filters=("campaign_id", "currency"),
        ranges=("day",),
        immutable=("campaign_id", "day"),
    )
)

SOCIAL_STATS = resources.register(
    resources.ResourceSpec(
        key="social-stats",
        object_type="social_stats",
        model=SocialStatsDaily,
        fields=SocialStatsIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="marketing",
        filters=("platform", "account_ref"),
        ranges=("day",),
        immutable=("platform", "account_ref", "day"),
    )
)

SITE_CONTENT = resources.register(
    resources.ResourceSpec(
        key="site-content",
        object_type="site_content",
        model=SiteContent,
        fields=SiteContentIn,
        read="marketing.read",
        manage="marketing.manage",
        tag="site",
        search=("key",),
        filters=("locale", "published", "key"),
        immutable=("key", "locale"),
    )
)


class _TouchFields(BaseModel):
    contact_id: UUID | None = None
    deal_id: UUID | None = None
    source_id: UUID | None = None
    ad_campaign_id: UUID | None = None
    visitor_id: str | None = None
    channel: str
    utm_source: str | None = None
    utm_medium: str | None = None
    utm_campaign: str | None = None
    utm_content: str | None = None
    click_id_kind: str | None = None
    landing_url: str | None = None
    referrer: str | None = None
    is_direct: bool = False
    occurred_at: Any = None


TOUCHPOINTS = resources.register(
    resources.ResourceSpec(
        key="touchpoints",
        object_type="touchpoint",
        model=Touchpoint,
        fields=_TouchFields,
        read="ads.read",
        manage="ads.manage",
        tag="ads",
        filters=("contact_id", "deal_id", "source_id", "ad_campaign_id", "channel", "is_direct"),
        ranges=("occurred_at",),
        creatable=False,
        updatable=False,
        deletable=False,
    )
)


@dataclass(frozen=True, slots=True)
class SpendRow:
    campaign_external_id: str
    campaign_name: str
    day: date
    impressions: int
    clicks: int
    spend: Decimal
    currency: str
    leads: int


async def upsert_spend(session: AsyncSession, account: AdAccount, rows: Iterable[SpendRow]) -> int:
    """Ulagichdan kelgan kunlik xarajat: kampaniya topiladi/yaratiladi, kun bo'yicha yangilanadi."""
    count = 0
    campaigns: dict[str, AdCampaign] = {}
    for row in rows:
        campaign = campaigns.get(row.campaign_external_id)
        if campaign is None:
            campaign = await session.scalar(
                select(AdCampaign).where(
                    AdCampaign.tenant_id == account.tenant_id,
                    AdCampaign.ad_account_id == account.id,
                    AdCampaign.external_id == row.campaign_external_id,
                    AdCampaign.deleted_at.is_(None),
                )
            )
            if campaign is None:
                campaign = AdCampaign(
                    tenant_id=account.tenant_id,
                    ad_account_id=account.id,
                    platform=account.platform,
                    external_id=row.campaign_external_id,
                    name=row.campaign_name or row.campaign_external_id,
                    market=account.market,
                    utm_campaign=row.campaign_external_id,
                )
                session.add(campaign)
                await session.flush()
                await ensure_campaign_source(session, campaign)
            elif row.campaign_name and campaign.name != row.campaign_name:
                campaign.name = row.campaign_name
            campaigns[row.campaign_external_id] = campaign
        statement = insert(AdSpendDaily).values(
            tenant_id=account.tenant_id,
            campaign_id=campaign.id,
            day=row.day,
            impressions=row.impressions,
            clicks=row.clicks,
            spend=row.spend,
            currency=row.currency,
            platform_leads=row.leads,
        )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=["tenant_id", "campaign_id", "day"],
                set_={
                    "impressions": statement.excluded.impressions,
                    "clicks": statement.excluded.clicks,
                    "spend": statement.excluded.spend,
                    "platform_leads": statement.excluded.platform_leads,
                },
            )
        )
        count += 1
    await session.flush()
    return count
