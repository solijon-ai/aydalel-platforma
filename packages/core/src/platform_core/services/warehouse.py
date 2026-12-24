"""Ombor (CLAUDE.md 7.9): partiyalar, bron (bron qilinganini boshqa menejer sota olmaydi),
yuk chiqarish; tosh og'irligi va mashina kalkulyatori (sozlamadan, kodga yozilmagan)."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core import resources
from platform_core.errors import Conflict, NotFound, ValidationFailed
from platform_core.models.crm import Deal, Product
from platform_core.models.finance import Delivery, Reservation, StockBatch
from platform_core.money import ZERO, q2
from platform_core.rbac import Principal
from platform_core.schemas.finance import DeliveryIn, StockBatchIn, StoneCalcIn, StoneCalcOut
from platform_core.services import audit, catalog, deals, outbox, public_site, settings


async def _batch_unit(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: StockBatch | None
) -> dict[str, Any]:
    if data.get("unit_code") and not await catalog.unit_exists(
        session, principal.tenant_id, data["unit_code"]
    ):
        raise ValidationFailed("catalog.unknown_unit", details={"unit": data["unit_code"]})
    if existing is not None and "quantity" in data and data["quantity"] < existing.reserved:
        raise Conflict("stock.below_reserved", details={"reserved": str(existing.reserved)})
    return data


STOCK = resources.register(
    resources.ResourceSpec(
        key="stock-batches",
        object_type="stock_batch",
        model=StockBatch,
        fields=StockBatchIn,
        read="stock.read",
        manage="stock.manage",
        tag="warehouse",
        search=("batch_code", "location", "grade"),
        filters=("product_id", "location", "grade", "unit_code"),
        ranges=("received_on",),
        readonly={"reserved": Decimal},
        immutable=("product_id", "batch_code"),
        before_save=_batch_unit,
    )
)


class _ReservationFields(BaseModel):
    batch_id: UUID
    product_id: UUID
    deal_id: UUID
    quantity: Decimal
    status: str
    expires_at: datetime | None = None
    reserved_by: UUID | None = None


RESERVATIONS = resources.register(
    resources.ResourceSpec(
        key="reservations",
        object_type="reservation",
        model=Reservation,
        fields=_ReservationFields,
        read="stock.read",
        manage="stock.reserve",
        tag="warehouse",
        owner_field="reserved_by",
        filters=("batch_id", "product_id", "deal_id", "status"),
        creatable=False,
        updatable=False,
        deletable=False,
    )
)


async def _delivery_defaults(
    session: AsyncSession, principal: Principal, data: dict[str, Any], existing: Delivery | None
) -> dict[str, Any]:
    if existing is None:
        deal = await session.scalar(
            select(Deal).where(Deal.tenant_id == principal.tenant_id, Deal.id == data["deal_id"])
        )
        if deal is None:
            raise ValidationFailed("validation.invalid_reference", details={"field": "deal_id"})
        data["currency"] = data.get("currency") or deal.currency
    if data.get("status") == "delivered" and (existing is None or existing.status != "delivered"):
        data["delivered_at"] = datetime.now(UTC)
    return data


async def _delivery_effects(
    session: AsyncSession,
    principal: Principal,
    delivery: Delivery,
    changes: dict[str, Any],
    created: bool,
) -> None:
    if "cost" in changes or created:
        deal = await session.get(Deal, delivery.deal_id)
        if deal is not None:
            total = await session.scalar(
                select(func.coalesce(func.sum(Delivery.cost), 0)).where(
                    Delivery.tenant_id == deal.tenant_id,
                    Delivery.deal_id == deal.id,
                    Delivery.status != "canceled",
                    Delivery.deleted_at.is_(None),
                )
            )
            deal.delivery_cost = q2(Decimal(total or 0))
            deal.profit_amount = deals.compute_profit(deal)
    if changes.get("status") == "delivered":
        await ship_deal(session, delivery.tenant_id, delivery.deal_id)
        await outbox.emit(
            session,
            tenant_id=delivery.tenant_id,
            event_type="delivery.completed",
            payload={"id": str(delivery.id), "deal_id": str(delivery.deal_id)},
        )
    await session.flush()


DELIVERIES = resources.register(
    resources.ResourceSpec(
        key="deliveries",
        object_type="delivery",
        model=Delivery,
        fields=DeliveryIn,
        read="stock.read",
        manage="deliveries.manage",
        tag="warehouse",
        filters=("deal_id", "status", "vehicle_type"),
        ranges=("scheduled_on",),
        readonly={"delivered_at": datetime},
        immutable=("deal_id",),
        before_save=_delivery_defaults,
        after_save=_delivery_effects,
    )
)


async def reserve(
    session: AsyncSession,
    principal: Principal,
    *,
    deal_id: UUID,
    batch_id: UUID,
    quantity: Decimal,
    days: int = 7,
) -> Reservation:
    """Bron: partiya qatori bloklanadi, mavjud (qoldiq − bron) yetmasa — rad etiladi."""
    deal = await deals.load_deal(session, principal, deal_id, manage=True)
    if deal.stage_kind == "lost":
        raise Conflict("deals.closed")
    batch = await session.scalar(
        select(StockBatch)
        .where(
            StockBatch.tenant_id == principal.tenant_id,
            StockBatch.id == batch_id,
            StockBatch.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if batch is None:
        raise NotFound()
    available = batch.quantity - batch.reserved
    if quantity > available:
        raise Conflict("stock.not_enough", details={"available": str(available)})
    batch.reserved += quantity
    reservation = Reservation(
        tenant_id=principal.tenant_id,
        batch_id=batch.id,
        product_id=batch.product_id,
        deal_id=deal.id,
        quantity=quantity,
        expires_at=datetime.now(UTC) + timedelta(days=days),
        reserved_by=principal.membership_id,
        created_by=principal.membership_id,
    )
    session.add(reservation)
    await session.flush()
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="stock.reserved",
        object_type="stock_batch",
        object_id=batch.id,
        new={"deal_id": str(deal.id), "quantity": str(quantity)},
    )
    await outbox.emit(
        session,
        tenant_id=principal.tenant_id,
        event_type="stock.reserved",
        payload={"batch_id": str(batch.id), "deal_id": str(deal.id), "quantity": str(quantity)},
    )
    return reservation


async def _release(session: AsyncSession, reservation: Reservation, status: str) -> None:
    batch = await session.scalar(
        select(StockBatch).where(StockBatch.id == reservation.batch_id).with_for_update()
    )
    if batch is not None:
        batch.reserved = max(ZERO, batch.reserved - reservation.quantity)
        if status == "shipped":
            batch.quantity = max(ZERO, batch.quantity - reservation.quantity)
    reservation.status = status
    await session.flush()


async def release(session: AsyncSession, principal: Principal, reservation_id: UUID) -> Reservation:
    reservation: Reservation = await resources.load(
        session,
        principal,
        RESERVATIONS,
        reservation_id,
        permission="stock.reserve",
        for_update=True,
    )
    if reservation.status != "active":
        raise Conflict("stock.reservation_closed")
    await _release(session, reservation, "released")
    await audit.record(
        session,
        tenant_id=principal.tenant_id,
        actor=principal,
        action="stock.released",
        object_type="reservation",
        object_id=reservation.id,
    )
    return reservation


async def ship_deal(session: AsyncSession, tenant_id: UUID, deal_id: UUID) -> int:
    """Yuk chiqarildi: bitimning faol bronlari qoldiqdan ayiriladi."""
    reservations = (
        await session.scalars(
            select(Reservation)
            .where(
                Reservation.tenant_id == tenant_id,
                Reservation.deal_id == deal_id,
                Reservation.status == "active",
            )
            .with_for_update()
        )
    ).all()
    for reservation in reservations:
        await _release(session, reservation, "shipped")
    return len(reservations)


async def expire_reservations(session: AsyncSession, tenant_id: UUID) -> int:
    """Muddati o'tgan bronlar bo'shatiladi (worker, har soat)."""
    expired = (
        await session.scalars(
            select(Reservation)
            .where(
                Reservation.tenant_id == tenant_id,
                Reservation.status == "active",
                Reservation.expires_at < datetime.now(UTC),
            )
            .with_for_update()
        )
    ).all()
    for reservation in expired:
        await _release(session, reservation, "released")
    return len(expired)


async def availability(session: AsyncSession, tenant_id: UUID) -> dict[UUID, Decimal]:
    rows = await session.execute(
        select(StockBatch.product_id, func.sum(StockBatch.quantity - StockBatch.reserved))
        .where(StockBatch.tenant_id == tenant_id, StockBatch.deleted_at.is_(None))
        .group_by(StockBatch.product_id)
    )
    return {pid: Decimal(qty or 0) for pid, qty in rows}


async def _catalog_availability(
    session: AsyncSession, tenant_id: UUID, items: list[dict[str, Any]]
) -> None:
    """Saytda faqat "bor / buyurtmaga" — aniq qoldiq ochilmaydi."""
    stock = await availability(session, tenant_id)
    if not stock:
        return
    skus = {
        sku: pid
        for sku, pid in (
            await session.execute(
                select(Product.sku, Product.id).where(
                    Product.tenant_id == tenant_id, Product.sku.in_([i["sku"] for i in items])
                )
            )
        ).all()
    }
    for item in items:
        quantity = stock.get(skus.get(item["sku"]), ZERO)  # type: ignore[arg-type]
        item["availability"] = "in_stock" if quantity > 0 else "on_order"


public_site.CATALOG_ENRICHERS.append(_catalog_availability)


# --- Tosh kalkulyatori (stone_tools moduli, 7.9 / 7.15) ---


def stone_kg_per_m2(
    config: dict[str, Any], thickness_cm: Decimal, density_t_m3: Decimal | None = None
) -> Decimal:
    """1 m² og'irligi (kg): qalinlik × zichlik (tenant sozlamasi `stone.density_t_m3`)."""
    density = density_t_m3 or Decimal(str(config.get("density_t_m3", "2.7")))
    return q2(density * 1000 * thickness_cm / 100)


def stone_transport(config: dict[str, Any], weight: Decimal) -> tuple[int, str | None, int]:
    """Og'irlik → paddonlar soni, mashina turi va mashinalar soni (`stone` sozlamasidan)."""
    pallet_max = Decimal(str(config.get("pallet_max_kg", 1500)))
    pallets = max(1, math.ceil(weight / pallet_max))
    vehicles = sorted(config.get("vehicles") or [], key=lambda v: v["max_kg"])
    vehicle = next((v["code"] for v in vehicles if Decimal(str(v["max_kg"])) >= weight), None)
    vehicles_needed = 1
    if vehicle is None and vehicles:
        largest = vehicles[-1]
        vehicle = largest["code"]
        vehicles_needed = math.ceil(weight / Decimal(str(largest["max_kg"])))
    return pallets, vehicle, vehicles_needed


async def stone_calculation(
    session: AsyncSession, tenant_id: UUID, body: StoneCalcIn
) -> StoneCalcOut:
    """m² × qalinlik × zichlik → og'irlik, paddonlar, mashina turi, konteynerlar.

    Granit ≈ 2,7 t/m³: 1 sm ≈ 27 kg/m², 3 sm ≈ 81 kg/m². Zichlik, paddon sig'imi, mashinalar
    va konteyner chegaralari tenant sozlamasidan (`stone`) olinadi.
    """
    config = (await settings.get_settings_for(session, tenant_id)).get("stone") or {}
    kg_per_m2 = stone_kg_per_m2(config, body.thickness_cm, body.density_t_m3)
    weight = q2(kg_per_m2 * body.area_m2)
    pallets, vehicle, vehicles_needed = stone_transport(config, weight)
    container = config.get("container") or {"max_m2": 500, "max_kg": 25000}
    containers = 0
    if body.export:
        containers = max(
            math.ceil(body.area_m2 / Decimal(str(container["max_m2"]))),
            math.ceil(weight / Decimal(str(container["max_kg"]))),
        )
    price: dict[str, str] = {}
    unit_price: dict[str, str] = {}
    if body.sku:
        items = await public_site.catalog(session, tenant_id, "uz", sku=body.sku)
        if items:
            for currency, amount in items[0]["price_from"].items():
                unit_price[currency] = str(q2(Decimal(amount)))
                price[currency] = str(q2(Decimal(amount) * body.area_m2))
    return StoneCalcOut(
        area_m2=str(body.area_m2),
        thickness_cm=str(body.thickness_cm),
        kg_per_m2=str(kg_per_m2),
        weight_kg=str(weight),
        pallets=pallets,
        vehicle=vehicle,
        vehicles_needed=vehicles_needed,
        containers=containers,
        price=price,
        unit_price=unit_price,
    )
