"""Demo ma'lumot: `templates/<shablon>/demo.yaml` (faqat `seed-demo`, prod'da ishlamaydi).

Ma'lumot kodda emas, shablon papkasida turadi (CLAUDE.md 15: Aydalel qiymatlari yadroga
yozilmaydi). Hamma yozuv odatdagi servislar orqali yaratiladi — audit, hodisalar, narx tarixi,
bitim summalari va to'lov taqsimoti haqiqiy ishdagidek hisoblanadi. Keyin sanalar `days_ago`
bo'yicha orqaga suriladi, shunda direktor ekrani, trend va kogortalar bo'sh ko'rinmaydi.
"""

from __future__ import annotations

import importlib
import pkgutil
import re
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

import yaml
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

import platform_core.services as services_package
from platform_core import resources
from platform_core.config import get_settings
from platform_core.models import Account, Membership, Tenant
from platform_core.models.crm import (
    Deal,
    LeadSource,
    LostReason,
    Pipeline,
    PriceList,
    Product,
)
from platform_core.models.finance import FxRate, Payment
from platform_core.rbac import Principal
from platform_core.services import catalog, dashboard, deals, finance
from platform_core.timeutil import tenant_today

# Nisbiy sana: "+7d", "-3d", "+7d@10:00"
_RELATIVE = re.compile(r"^([+-]\d+)d(?:@(\d{2}:\d{2}))?$")


def load_all_resources() -> None:
    """Resurslar servis modullari import qilinganda ro'yxatdan o'tadi. `seed-demo` buyrug'i API'siz
    ishlaydi (hamma modul yuklanmagan), `records` bo'limi esa istalgan resursni ishlatadi —
    shuning uchun hammasi oldindan yuklanadi.
    """
    for info in pkgutil.iter_modules(services_package.__path__):
        importlib.import_module(f"{services_package.__name__}.{info.name}")


def demo_path(template_key: str) -> Path:
    return get_settings().templates_dir / template_key / "demo.yaml"


async def has_business_data(session: AsyncSession, tenant_id: UUID) -> bool:
    found = await session.scalar(select(Product.id).where(Product.tenant_id == tenant_id).limit(1))
    return found is not None


def _money(value: Any) -> Decimal:
    return Decimal(str(value))


class _Loader:
    def __init__(self, session: AsyncSession, principal: Principal) -> None:
        self.session = session
        self.principal = principal
        self.tenant_id = principal.tenant_id
        self.now = datetime.now(UTC)
        self.today = tenant_today(None, now=self.now)  # load() tenant zonasiga almashtiradi
        self.products: dict[str, Product] = {}
        self.prices: dict[str, dict[str, Decimal]] = {}
        self.contacts: dict[str, Any] = {}
        self.deals: dict[str, UUID] = {}
        self.campaigns: dict[str, UUID] = {}
        self.campaign_sources: dict[str, UUID] = {}
        self._members: dict[str, UUID] = {}
        self._sources: dict[str, UUID] = {}
        self.base_currency = "USD"
        self.default_price_list = ""

    async def _create(self, key: str, data: dict[str, Any]) -> Any:
        spec = resources.REGISTRY[key]
        payload = spec.create_schema.model_validate(data).model_dump()
        return await resources.create_item(self.session, self.principal, spec, payload)

    def _resolve(self, value: Any) -> Any:
        """`+7d` / `-3d` — bugundan nisbiy sana; `+7d@10:00` — sana-vaqt (UTC)."""
        if isinstance(value, str):
            match = _RELATIVE.match(value)
            if match:
                day = self.today + timedelta(days=int(match.group(1)))
                if match.group(2):
                    hour, minute = (int(x) for x in match.group(2).split(":"))
                    return datetime(
                        day.year, day.month, day.day, hour, minute, tzinfo=UTC
                    ).isoformat()
                return day.isoformat()
        return value

    async def records(self, sections: dict[str, list[dict[str, Any]]]) -> None:
        """Istalgan ro'yxatdan o'tgan resurs: `{resurs: [qatorlar]}`. `$contact: c01` va
        `$deal: <sarlavha>` — oldin yaratilgan mijoz/bitimga havola; `$product: SKU`;
        `$ref:<maydon>: <resurs>:<kod>` — kodi bor istalgan resurs yozuvi (masalan,
        `$ref:room_id: furniture-nodes:bedroom`).
        """
        load_all_resources()
        for key, rows in sections.items():
            for row in rows:
                data = {k: self._resolve(v) for k, v in row.items() if not k.startswith("$")}
                if "$contact" in row:
                    data["contact_id"] = self.contacts[row["$contact"]].id
                if "$deal" in row:
                    data["deal_id"] = self.deals[row["$deal"]]
                if "$product" in row:
                    data["product_id"] = self.products[row["$product"]].id
                for ref_key, ref in row.items():
                    if ref_key.startswith("$ref:"):
                        data[ref_key.removeprefix("$ref:")] = await self._by_code(str(ref))
                await self._create(key, data)

    async def _by_code(self, ref: str) -> UUID:
        resource, _, code = ref.partition(":")
        model: Any = resources.REGISTRY[resource].model
        found = await self.session.scalar(
            select(model.id).where(
                model.tenant_id == self.tenant_id, model.code == code, model.deleted_at.is_(None)
            )
        )
        if found is None:
            raise ValueError(f"demo: topilmadi: {ref}")
        return UUID(str(found))

    async def member(self, short: str | None) -> UUID | None:
        if not short:
            return None
        if short not in self._members:
            found = await self.session.scalar(
                select(Membership.id)
                .join(Account, Account.id == Membership.account_id)
                .where(Membership.tenant_id == self.tenant_id, Account.email.like(f"{short}@%"))
            )
            if found is None:
                raise ValueError(f"demo: xodim topilmadi: {short}")
            self._members[short] = found
        return self._members[short]

    async def source(self, code: str | None) -> UUID | None:
        if not code:
            return None
        if code not in self._sources:
            found = await self.session.scalar(
                select(LeadSource.id).where(
                    LeadSource.tenant_id == self.tenant_id, LeadSource.code == code
                )
            )
            if found is None:
                raise ValueError(f"demo: manba topilmadi: {code}")
            self._sources[code] = found
        return self._sources[code]

    # --- bo'limlar ---

    async def fx_rates(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            for days in (120, 0):
                day = self.today - timedelta(days=days)
                exists = await self.session.scalar(
                    select(FxRate.id).where(
                        FxRate.tenant_id == self.tenant_id,
                        FxRate.currency == row["currency"],
                        FxRate.day == day,
                    )
                )
                if exists is not None:
                    continue
                await self._create(
                    "fx-rates",
                    {
                        "currency": row["currency"],
                        "day": day,
                        "rate": row["rate"],
                        "source": "manual",
                    },
                )

    async def products_(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            product = await self._create(
                "products",
                {
                    "sku": row["sku"],
                    "name": row["name"],
                    "category": row.get("category"),
                    "unit_code": row["unit_code"],
                    "attributes": row.get("attributes", {}),
                    "is_public": row.get("is_public", True),
                },
            )
            self.products[row["sku"]] = product
            self.prices[row["sku"]] = {k: _money(v) for k, v in row.get("prices", {}).items()}
            for code, amount in row.get("prices", {}).items():
                price_list = await catalog.find_price_list(self.session, self.tenant_id, code)
                if price_list is None:
                    raise ValueError(f"demo: narx turi topilmadi: {code}")
                await catalog.set_price(
                    self.session,
                    self.principal,
                    price_list_id=price_list.id,
                    product_id=product.id,
                    amount=_money(amount),
                )
            if row.get("cost") is not None:
                await self._create(
                    "product-costs",
                    {
                        "product_id": product.id,
                        "cost_price": row["cost"],
                        "currency": self.base_currency,
                        "valid_from": self.today - timedelta(days=150),
                        "source": "manual",
                    },
                )
            for batch in row.get("stock", []):
                await self._create(
                    "stock-batches",
                    {
                        "product_id": product.id,
                        "unit_code": row["unit_code"],
                        "received_on": self.today - timedelta(days=40),
                        "cost_price": row.get("cost"),
                        **batch,
                    },
                )

    async def ad_campaigns(self, rows: list[dict[str, Any]]) -> None:
        accounts: dict[str, UUID] = {}
        for row in rows:
            platform = row["platform"]
            if platform not in accounts:
                account = await self._create(
                    "ad-accounts",
                    {
                        "platform": platform,
                        "external_id": f"demo-{platform}",
                        "name": f"Demo {platform}",
                        "currency": self.base_currency,
                    },
                )
                accounts[platform] = account.id
            campaign = await self._create(
                "ad-campaigns",
                {
                    "ad_account_id": accounts[platform],
                    "external_id": f"demo-{row['key']}",
                    "name": row["name"],
                    "utm_campaign": row.get("utm_campaign"),
                },
            )
            self.campaigns[row["key"]] = campaign.id
            clicks = int(row.get("daily_clicks", 50))
            for days in range(int(row.get("days", 60)), 0, -1):
                wave = 0.75 + (days % 7) / 12
                await self._create(
                    "ad-spend",
                    {
                        "campaign_id": campaign.id,
                        "day": self.today - timedelta(days=days),
                        "impressions": int(clicks * 38 * wave),
                        "clicks": int(clicks * wave),
                        "spend": (_money(row["daily_spend"]) * Decimal(str(wave))).quantize(
                            Decimal("0.01")
                        ),
                        "currency": self.base_currency,
                        "platform_leads": max(1, int(clicks * wave / 40)),
                    },
                )
            # Kampaniyaning o'z manbasi (ensure_campaign_source): shu manbali bitimlar ROAS'ga kiradi.
            if campaign.source_id is not None:
                self.campaign_sources[row["key"]] = campaign.source_id

    async def contacts_(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            company_id = None
            owner_id = await self.member(row.get("owner"))
            source_id = (
                self.campaign_sources[row["campaign"]]
                if row.get("campaign")
                else await self.source(row.get("source"))
            )
            if row.get("company"):
                company = await self._create(
                    "companies",
                    {
                        "name": row["company"],
                        "kind": row.get("kind"),
                        "city": row.get("city"),
                        "country": row.get("country", "UZ"),
                        "owner_id": owner_id,
                        "source_id": source_id,
                    },
                )
                company_id = company.id
            contact = await self._create(
                "contacts",
                {
                    "full_name": row["full_name"],
                    "kind": row.get("kind"),
                    "phone": row.get("phone"),
                    "city": row.get("city"),
                    "country": row.get("country", "UZ"),
                    "language": row.get("language", "uz"),
                    "company_id": company_id,
                    "owner_id": owner_id,
                    "source_id": source_id,
                },
            )
            self.contacts[row["key"]] = contact

    async def deals_(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            contact = self.contacts[row["contact"]]
            pipeline_id = None
            if row.get("pipeline"):
                pipeline_id = await self.session.scalar(
                    select(Pipeline.id).where(
                        Pipeline.tenant_id == self.tenant_id, Pipeline.code == row["pipeline"]
                    )
                )
            created = await self._create(
                "deals",
                {
                    "title": row["title"],
                    "pipeline_id": pipeline_id,
                    "contact_id": contact.id,
                    "company_id": contact.company_id,
                    "owner_id": contact.owner_id,
                    "source_id": contact.source_id,
                    "currency": self.base_currency,
                    "market": row.get("market", "domestic"),
                },
            )
            deal_id = created.id
            self.deals[row["title"]] = deal_id
            price_list = row.get("price_list") or self.default_price_list
            for index, item in enumerate(row.get("items", [])):
                sku = item["sku"]
                await deals.add_item(
                    self.session,
                    self.principal,
                    deal_id,
                    {
                        "product_id": self.products[sku].id,
                        "quantity": _money(item["quantity"]),
                        "unit_price": self.prices[sku][price_list],
                        "discount_amount": _money(row["discount"])
                        if index == 0 and row.get("discount")
                        else Decimal(0),
                        "position": index,
                    },
                )
            deal = await self.session.get(Deal, deal_id)
            if deal is None:
                raise RuntimeError("demo: bitim yo'qoldi")
            stage = await deals.stage_by_code(
                self.session, self.tenant_id, deal.pipeline_id, row["stage"]
            )
            if stage is None:
                raise ValueError(f"demo: bosqich topilmadi: {row['stage']}")
            lost_reason_id = None
            if row.get("lost"):
                lost_reason_id = await self.session.scalar(
                    select(LostReason.id).where(
                        LostReason.tenant_id == self.tenant_id, LostReason.code == row["lost"]
                    )
                )
            if stage.id != deal.stage_id:
                await deals.move_stage(
                    self.session,
                    self.principal,
                    deal_id,
                    stage_id=stage.id,
                    lost_reason_id=lost_reason_id,
                )
            created_at = self.now - timedelta(days=int(row.get("days_ago", 0)), hours=3)
            closed_at = min(self.now, created_at + timedelta(days=4))
            paid_share = Decimal(str(row.get("paid", 0)))
            if paid_share > 0 and deal.amount > 0:
                await finance.record_payment(
                    self.session,
                    tenant_id=self.tenant_id,
                    actor=self.principal,
                    data={
                        "direction": "in",
                        "method": "bank" if contact.company_id else "cash",
                        "amount": (deal.amount * paid_share).quantize(Decimal("0.01")),
                        "currency": deal.currency,
                        "contact_id": contact.id,
                        "deal_id": deal_id,
                        "received_at": closed_at,
                    },
                )
            await self._backdate_deal(deal, created_at, closed_at)

    async def _backdate_deal(self, deal: Deal, created_at: datetime, closed_at: datetime) -> None:
        values: dict[str, Any] = {"created_at": created_at}
        if deal.first_contact_at is not None:
            values["first_contact_at"] = created_at + timedelta(minutes=7)
        for column in ("won_at", "lost_at", "closed_at"):
            if getattr(deal, column) is not None:
                values[column] = closed_at
        await self.session.execute(update(Deal).where(Deal.id == deal.id).values(**values))
        await self.session.execute(
            update(Payment)
            .where(Payment.tenant_id == self.tenant_id, Payment.deal_id == deal.id)
            .values(created_at=closed_at)
        )

    async def expenses(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            data = dict(row)
            days = int(data.pop("days_ago", 0))
            await self._create(
                "expenses",
                {
                    "currency": self.base_currency,
                    "spent_on": self.today - timedelta(days=days),
                    **data,
                },
            )

    async def tasks(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            await self._create(
                "tasks",
                {
                    "title": row["title"],
                    "kind": row.get("kind", "todo"),
                    "assignee_id": await self.member(row.get("assignee")),
                    "contact_id": self.contacts[row["contact"]].id if row.get("contact") else None,
                    "due_at": self.now + timedelta(days=int(row.get("due_days", 1))),
                },
            )

    async def kpi_plans(self, rows: list[dict[str, Any]]) -> None:
        for row in rows:
            await self._create(
                "kpi-plans",
                {
                    "period": self.today.replace(day=1),
                    "membership_id": await self.member(row.get("owner")),
                    "metric": row["metric"],
                    "target": row["target"],
                },
            )


async def load(session: AsyncSession, principal: Principal, template_key: str) -> int:
    """Demo ma'lumotni yuklaydi. Yuklangan bo'limlar sonini qaytaradi (fayl bo'lmasa 0)."""
    if get_settings().env == "prod":
        raise RuntimeError("Demo ma'lumot prod muhitga yuklanmaydi")
    path = demo_path(template_key)
    if not path.exists():
        return 0
    data: dict[str, Any] = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    loader = _Loader(session, principal)
    tenant = await session.get(Tenant, principal.tenant_id)
    if tenant is None:
        raise RuntimeError("demo: tenant topilmadi")
    loader.base_currency = tenant.base_currency
    # "Bugun" — tenant zonasida (UTC kuni emas), nisbiy sanalar shundan hisoblanadi.
    loader.today = tenant_today(tenant.timezone, now=loader.now)
    loader.default_price_list = str(data.pop("default_price_list", "") or "") or str(
        await session.scalar(
            select(PriceList.code).where(
                PriceList.tenant_id == principal.tenant_id, PriceList.is_default.is_(True)
            )
        )
        or ""
    )
    steps = (
        ("fx_rates", loader.fx_rates),
        ("products", loader.products_),
        ("ad_campaigns", loader.ad_campaigns),
        ("contacts", loader.contacts_),
        ("deals", loader.deals_),
        ("expenses", loader.expenses),
        ("tasks", loader.tasks),
        ("kpi_plans", loader.kpi_plans),
        ("records", loader.records),
    )
    done = 0
    for name, step in steps:
        if data.get(name):
            await step(data[name])
            done += 1
    unknown = set(data) - {name for name, _ in steps}
    if unknown:
        raise ValueError(f"demo: noma'lum bo'limlar: {sorted(unknown)}")
    await session.flush()
    await dashboard.refresh_aggregates(session, principal.tenant_id, days=130)
    return done
