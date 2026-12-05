"""Nasiya (bo'lib to'lash) provayderlari: Uzum Nasiya va Alif Nasiya — merchant ulagichi.

Holat: INTERFEYS TAYYOR, HAQIQIY API CHAQIRUVI YO'Q. Ikkala provayder ham merchant API
hujjatini faqat shartnoma imzolangandan keyin beradi; endpoint, imzo usuli va javob formati
o'ylab topilmaydi. Shuning uchun:

- kompaniya merchant kalitlarini kiritmagan bo'lsa (`secrets` da `nasiya:<provayder>` yo'q),
  ulagich umuman chaqirilmaydi — oldindan buyurtma faqat mijozning tanlovini yozadi, ariza
  menejer tomonidan qo'lda rasmiylashtiriladi;
- kalitlar bor, lekin quyidagi `TODO(nasiya-api)` joylari to'ldirilmagan bo'lsa, chaqiruv
  `ConnectorError(..., "not_implemented")` beradi va worker buyurtmani `manual` holatiga o'tkazadi
  (tizim yiqilmaydi, menejerga ko'rinadi).

Hujjat kelgach to'ldirish kerak bo'lgan joylar `TODO(nasiya-api)` bilan belgilangan. Umumiy
qoidalar (CLAUDE.md 10): faqat `http.request` orqali (qayta urinish, vaqt chegarasi), sir
argument sifatida keladi va logga/xato matniga chiqmaydi, idempotentlik — `reference` (bizning
buyurtma ID'miz) provayderga "merchant order id" sifatida beriladi.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Literal, Protocol

from platform_connectors.http import ConnectorError

Provider = Literal["uzum_nasiya", "alif_nasiya"]
ApplicationStatus = Literal["submitted", "approved", "rejected", "pending"]


@dataclass(frozen=True, slots=True)
class Credentials:
    """Merchant kalitlari (`secrets` dagi JSON). Maydonlar nomi — hujjat kelgach aniqlanadi."""

    values: dict[str, str]

    def get(self, key: str) -> str:
        return self.values.get(key, "")


@dataclass(frozen=True, slots=True)
class ApplicationItem:
    name: str
    quantity: int
    price: Decimal


@dataclass(frozen=True, slots=True)
class ApplicationRequest:
    """Bo'lib to'lash arizasi. Shaxsiy ma'lumot — faqat ariza uchun keraklisi."""

    reference: str  # bizning oldindan buyurtma ID'miz (idempotentlik kaliti)
    amount: Decimal
    currency: str
    phone: str
    full_name: str
    items: list[ApplicationItem] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class ApplicationResult:
    application_id: str
    status: ApplicationStatus
    # Mijoz o'zi tasdiqlaydigan sahifa (SMS kod, shartnoma), agar provayder bersa.
    redirect_url: str | None = None


class NasiyaClient(Protocol):
    provider: Provider

    async def create_application(self, request: ApplicationRequest) -> ApplicationResult: ...

    async def get_status(self, application_id: str) -> ApplicationResult: ...


def parse_credentials(raw: str) -> Credentials:
    """`secrets` dagi JSON matn → kalitlar. Noto'g'ri bo'lsa — xato (matnda sir yo'q)."""
    try:
        data = json.loads(raw)
    except ValueError as exc:
        raise ConnectorError("nasiya", "bad_credentials") from exc
    if not isinstance(data, dict):
        raise ConnectorError("nasiya", "bad_credentials")
    return Credentials({str(k): str(v) for k, v in data.items()})


class _NotYetIntegrated:
    """Umumiy qobiq: hujjat kelguncha har bir chaqiruv `not_implemented` beradi."""

    provider: Provider

    def __init__(self, credentials: Credentials) -> None:
        self._credentials = credentials

    async def create_application(self, request: ApplicationRequest) -> ApplicationResult:
        # TODO(nasiya-api): merchant API hujjati bo'yicha:
        #   1) autentifikatsiya (token yoki imzo) — kalitlar `self._credentials` dan;
        #   2) `http.request(self.provider, "POST", <ariza endpointi>, json=...)`;
        #   3) javobdan ariza ID va holatni `ApplicationResult` ga o'girish;
        #   4) `request.reference` ni merchant buyurtma ID'si sifatida yuborish (takror so'rov
        #      yangi ariza ochmasin).
        del request
        raise ConnectorError(self.provider, "not_implemented")

    async def get_status(self, application_id: str) -> ApplicationResult:
        # TODO(nasiya-api): ariza holatini so'rash endpointi va holatlar xaritasi
        #   (provayder holati → submitted / approved / rejected / pending).
        del application_id
        raise ConnectorError(self.provider, "not_implemented")


class UzumNasiya(_NotYetIntegrated):
    provider: Provider = "uzum_nasiya"


class AlifNasiya(_NotYetIntegrated):
    provider: Provider = "alif_nasiya"


def client_for(provider: str, credentials: Credentials) -> NasiyaClient:
    if provider == "uzum_nasiya":
        return UzumNasiya(credentials)
    if provider == "alif_nasiya":
        return AlifNasiya(credentials)
    raise ConnectorError("nasiya", "unknown_provider")
