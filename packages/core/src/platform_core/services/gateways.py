"""Payme (Merchant API, JSON-RPC) va Click (Prepare/Complete) — invoys bo'yicha to'lov.

Mijoz invoys raqami bilan to'laydi; tranzaksiya holati `provider_transactions` da, muvaffaqiyatli
to'lov `payments` ga (kurs va asosiy valyuta bilan) tushadi va invoys/bitimga taqsimlanadi.
Imzo (Payme: Basic auth, Click: md5 sign_string) API qatlamida, sir bilan tekshiriladi.
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from platform_core.models.finance import Invoice, Payment, ProviderTransaction
from platform_core.money import q2
from platform_core.services import finance

PAYME_TIMEOUT_MS = 12 * 3600 * 1000


class PaymeError(Exception):
    def __init__(self, code: int, message: str, data: str | None = None) -> None:
        self.code = code
        self.message = message
        self.data = data
        super().__init__(message)

    def body(self) -> dict[str, Any]:
        error: dict[str, Any] = {
            "code": self.code,
            "message": {"uz": self.message, "ru": self.message, "en": self.message},
        }
        if self.data:
            error["data"] = self.data
        return error


def _ms(moment: datetime | None) -> int:
    return int(moment.timestamp() * 1000) if moment else 0


async def _invoice(
    session: AsyncSession, tenant_id: UUID, account: dict[str, Any], field: str
) -> Invoice:
    number = str(account.get(field) or "")
    invoice = await session.scalar(
        select(Invoice)
        .where(
            Invoice.tenant_id == tenant_id, Invoice.number == number, Invoice.deleted_at.is_(None)
        )
        .with_for_update()
    )
    if invoice is None or invoice.status not in {"issued", "partially_paid"}:
        raise PaymeError(-31050, "Invoice not found", field)
    if invoice.currency != "UZS":
        raise PaymeError(-31051, "Invoice currency is not UZS", field)
    return invoice


def _tiyin(invoice: Invoice) -> int:
    return int(q2(invoice.amount - invoice.paid_amount) * 100)


async def _transaction(
    session: AsyncSession, tenant_id: UUID, external_id: str
) -> ProviderTransaction:
    tx = await session.scalar(
        select(ProviderTransaction)
        .where(
            ProviderTransaction.tenant_id == tenant_id,
            ProviderTransaction.provider == "payme",
            ProviderTransaction.external_id == external_id,
        )
        .with_for_update()
    )
    if tx is None:
        raise PaymeError(-31003, "Transaction not found")
    return tx


def _tx_state(tx: ProviderTransaction) -> dict[str, Any]:
    return {
        "create_time": tx.provider_time,
        "perform_time": _ms(tx.perform_time),
        "cancel_time": _ms(tx.cancel_time),
        "transaction": str(tx.id),
        "state": tx.state,
        "reason": tx.reason,
    }


async def payme(
    session: AsyncSession,
    tenant_id: UUID,
    method: str,
    params: dict[str, Any],
    *,
    field: str = "invoice",
) -> dict[str, Any]:
    """Payme Merchant API usuli → `result` (xato bo'lsa `PaymeError`)."""
    account = params.get("account") or {}
    if method == "CheckPerformTransaction":
        invoice = await _invoice(session, tenant_id, account, field)
        if int(params.get("amount", 0)) != _tiyin(invoice):
            raise PaymeError(-31001, "Incorrect amount")
        return {"allow": True}

    if method == "CreateTransaction":
        external_id = str(params["id"])
        existing = await session.scalar(
            select(ProviderTransaction).where(
                ProviderTransaction.tenant_id == tenant_id,
                ProviderTransaction.provider == "payme",
                ProviderTransaction.external_id == external_id,
            )
        )
        if existing is not None:
            if existing.state != 1:
                raise PaymeError(-31008, "Transaction is not active")
            return {
                "create_time": existing.provider_time,
                "transaction": str(existing.id),
                "state": 1,
            }
        invoice = await _invoice(session, tenant_id, account, field)
        if int(params.get("amount", 0)) != _tiyin(invoice):
            raise PaymeError(-31001, "Incorrect amount")
        busy = await session.scalar(
            select(ProviderTransaction.id).where(
                ProviderTransaction.tenant_id == tenant_id,
                ProviderTransaction.invoice_id == invoice.id,
                ProviderTransaction.state == 1,
            )
        )
        if busy is not None:
            raise PaymeError(-31099, "Invoice is awaiting another payment", field)
        tx = ProviderTransaction(
            tenant_id=tenant_id,
            provider="payme",
            external_id=external_id,
            invoice_id=invoice.id,
            amount=q2(Decimal(int(params["amount"])) / 100),
            state=1,
            provider_time=int(params.get("time", _ms(datetime.now(UTC)))),
        )
        session.add(tx)
        await session.flush()
        return {"create_time": tx.provider_time, "transaction": str(tx.id), "state": 1}

    if method == "PerformTransaction":
        tx = await _transaction(session, tenant_id, str(params["id"]))
        if tx.state == 2:
            return {"transaction": str(tx.id), "perform_time": _ms(tx.perform_time), "state": 2}
        if tx.state != 1:
            raise PaymeError(-31008, "Transaction is not active")
        if _ms(datetime.now(UTC)) - tx.provider_time > PAYME_TIMEOUT_MS:
            tx.state, tx.reason, tx.cancel_time = -1, 4, datetime.now(UTC)
            await session.flush()
            raise PaymeError(-31008, "Transaction timed out")
        payment = await finance.record_payment(
            session,
            tenant_id=tenant_id,
            data={
                "method": "payme",
                "amount": tx.amount,
                "currency": "UZS",
                "invoice_id": tx.invoice_id,
                "note": "Payme",
            },
            provider="payme",
            external_id=tx.external_id,
        )
        tx.state, tx.perform_time, tx.payment_id = 2, datetime.now(UTC), payment.id
        await session.flush()
        return {"transaction": str(tx.id), "perform_time": _ms(tx.perform_time), "state": 2}

    if method == "CancelTransaction":
        tx = await _transaction(session, tenant_id, str(params["id"]))
        if tx.state in (-1, -2):
            return {
                "transaction": str(tx.id),
                "cancel_time": _ms(tx.cancel_time),
                "state": tx.state,
            }
        tx.reason = int(params.get("reason", 0)) or None
        tx.cancel_time = datetime.now(UTC)
        if tx.state == 1:
            tx.state = -1
        elif tx.state == 2:
            tx.state = -2
            original = await session.get(Payment, tx.payment_id) if tx.payment_id else None
            if original is not None:
                original.status = "refunded"
                await finance.record_payment(
                    session,
                    tenant_id=tenant_id,
                    data={
                        "direction": "out",
                        "method": "payme",
                        "amount": tx.amount,
                        "currency": "UZS",
                        "invoice_id": tx.invoice_id,
                        "note": "Payme bekor qilindi",
                    },
                    provider="payme-refund",
                    external_id=tx.external_id,
                )
        await session.flush()
        return {"transaction": str(tx.id), "cancel_time": _ms(tx.cancel_time), "state": tx.state}

    if method == "CheckTransaction":
        return _tx_state(await _transaction(session, tenant_id, str(params["id"])))

    if method == "GetStatement":
        rows = (
            await session.scalars(
                select(ProviderTransaction).where(
                    ProviderTransaction.tenant_id == tenant_id,
                    ProviderTransaction.provider == "payme",
                    ProviderTransaction.provider_time >= int(params.get("from", 0)),
                    ProviderTransaction.provider_time <= int(params.get("to", 0)),
                )
            )
        ).all()
        return {
            "transactions": [
                {
                    "id": tx.external_id,
                    "time": tx.provider_time,
                    "amount": int(tx.amount * 100),
                    "account": {field: str(tx.invoice_id)},
                    **_tx_state(tx),
                }
                for tx in rows
            ]
        }
    raise PaymeError(-32601, "Method not found")


# --- Click ---


def click_sign(secret_key: str, form: dict[str, str], *, complete: bool) -> str:
    parts = [
        form.get("click_trans_id", ""),
        form.get("service_id", ""),
        secret_key,
        form.get("merchant_trans_id", ""),
    ]
    if complete:
        parts.append(form.get("merchant_prepare_id", ""))
    parts += [form.get("amount", ""), form.get("action", ""), form.get("sign_time", "")]
    return hashlib.md5("".join(parts).encode(), usedforsecurity=False).hexdigest()


def click_signature_valid(secret_key: str, form: dict[str, str], *, complete: bool) -> bool:
    return hmac.compare_digest(
        click_sign(secret_key, form, complete=complete), form.get("sign_string", "")
    )


async def click(
    session: AsyncSession, tenant_id: UUID, form: dict[str, str], *, complete: bool
) -> dict[str, Any]:
    base: dict[str, Any] = {
        "click_trans_id": form.get("click_trans_id"),
        "merchant_trans_id": form.get("merchant_trans_id"),
    }

    def error(code: int, note: str) -> dict[str, Any]:
        return {**base, "error": code, "error_note": note}

    invoice = await session.scalar(
        select(Invoice)
        .where(
            Invoice.tenant_id == tenant_id,
            Invoice.number == form.get("merchant_trans_id", ""),
            Invoice.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if invoice is None or invoice.currency != "UZS":
        return error(-5, "Invoice not found")
    try:
        amount = q2(Decimal(form.get("amount", "0")))
    except ArithmeticError:
        return error(-2, "Incorrect amount")
    external_id = str(form.get("click_trans_id", ""))
    tx = await session.scalar(
        select(ProviderTransaction)
        .where(
            ProviderTransaction.tenant_id == tenant_id,
            ProviderTransaction.provider == "click",
            ProviderTransaction.external_id == external_id,
        )
        .with_for_update()
    )
    if not complete:
        if invoice.status == "paid":
            return error(-4, "Already paid")
        if amount != q2(invoice.amount - invoice.paid_amount):
            return error(-2, "Incorrect amount")
        if tx is None:
            tx = ProviderTransaction(
                tenant_id=tenant_id,
                provider="click",
                external_id=external_id,
                invoice_id=invoice.id,
                amount=amount,
                state=1,
                provider_time=_ms(datetime.now(UTC)),
            )
            session.add(tx)
            await session.flush()
        return {**base, "merchant_prepare_id": str(tx.id), "error": 0, "error_note": "Success"}

    if tx is None or str(tx.id) != form.get("merchant_prepare_id"):
        return error(-6, "Transaction not found")
    if tx.state == 2:
        return {
            **base,
            "merchant_confirm_id": str(tx.payment_id),
            "error": -4,
            "error_note": "Already paid",
        }
    if form.get("error", "0") not in ("0", ""):
        tx.state, tx.cancel_time = -1, datetime.now(UTC)
        await session.flush()
        return error(-9, "Transaction cancelled")
    payment = await finance.record_payment(
        session,
        tenant_id=tenant_id,
        data={
            "method": "click",
            "amount": tx.amount,
            "currency": "UZS",
            "invoice_id": invoice.id,
            "note": "Click",
        },
        provider="click",
        external_id=external_id,
    )
    tx.state, tx.perform_time, tx.payment_id = 2, datetime.now(UTC), payment.id
    await session.flush()
    return {**base, "merchant_confirm_id": str(payment.id), "error": 0, "error_note": "Success"}
