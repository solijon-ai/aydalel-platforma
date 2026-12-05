"""Marja/shaxsiy ma'lumot sizib chiqishiga qarshi: audit maskalash, haftalik xulosa (marja bilan
qurilgan) faqat `finance.view_margin` egasiga, fayllar `own`/`team` doirasida, AI tarjimasiga
telefon/email/karta ketmaydi."""

from __future__ import annotations

from typing import Any

import httpx

from platform_connectors import llm
from platform_core import resources
from platform_core.db.session import db_context
from platform_core.models.inbox import Message
from platform_core.schemas.ai import LlmResult
from platform_core.security.masking import MASK, SENSITIVE_FINANCE_FIELDS, mask_mapping
from platform_core.services import ai
from platform_workers import handlers
from tests.helpers import (
    API,
    add_staff,
    login_owner,
    login_staff,
    login_with_2fa,
    make_company,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 50


# --- 1. Audit: barcha maxfiy moliyaviy maydonlar maskalanadi (ichma-ich ham) ---


def test_audit_masking_covers_every_sensitive_field() -> None:
    assert resources.SENSITIVE_FIELDS == SENSITIVE_FINANCE_FIELDS
    data = {field: "123.45" for field in SENSITIVE_FINANCE_FIELDS}
    masked = mask_mapping(
        {
            **data,
            "amount": "1000.00",
            "nested": {"profit_amount": "50.00", "title": "Bitim"},
            "items": [{"unit_cost": "7.00", "quantity": "3"}, {"min_price": "9.00"}],
            "estimate": {"lines": [{"profit_estimate": "1.00", "sku": "KS-3"}]},
        }
    )
    assert all(masked[field] == MASK for field in SENSITIVE_FINANCE_FIELDS)
    assert masked["amount"] == "1000.00"
    assert masked["nested"] == {"profit_amount": MASK, "title": "Bitim"}
    assert masked["items"] == [{"unit_cost": MASK, "quantity": "3"}, {"min_price": MASK}]
    assert masked["estimate"] == {"lines": [{"profit_estimate": MASK, "sku": "KS-3"}]}
    assert "123.45" not in str(masked) and "50.00" not in str(masked)


# --- 4. AI tarjimasi va xodim konteksti: shaxsiy ma'lumot o'rinbosar bilan ---

_BODY = "Narxi qancha? Tel: +998 90 123 45 67, email ali@example.test, karta 8600 1234 5678 9012"


def test_redact_reversible_roundtrip() -> None:
    redacted, mapping = ai.redact_reversible(_BODY)
    for secret in ("+998 90 123 45 67", "ali@example.test", "8600 1234 5678 9012"):
        assert secret not in redacted
    assert "[KARTA_1]" in redacted and "[EMAIL_2]" in redacted and "[TELEFON_3]" in redacted
    assert ai.restore_redacted(redacted, mapping) == _BODY
    # Deterministik: bir xil matn — bir xil xarita (apply_translation shunga tayanadi).
    assert ai.redact_reversible(_BODY) == (redacted, mapping)


def test_translate_prompt_sends_no_personal_data() -> None:
    _, user = ai.translate_prompt(_BODY, "zh")
    assert "+998 90 123 45 67" not in user and "ali@example.test" not in user
    assert "8600 1234 5678 9012" not in user and "[TELEFON_3]" in user


class _FakeSession:
    async def flush(self) -> None:
        return None


async def test_apply_translation_restores_placeholders() -> None:
    message = Message(body=_BODY, translations={}, language=None)
    translated = "价格多少？电话：[TELEFON_3]，邮箱 [EMAIL_2]，卡 [KARTA_1]"
    result = LlmResult(
        "", {"language": "uz", "translation": translated}, False, "end_turn", "m", 1, 1, 1
    )
    session: Any = _FakeSession()
    await ai.apply_translation(session, message, "zh", result)
    out = message.translations["zh"]
    assert "+998 90 123 45 67" in out and "ali@example.test" in out
    assert "8600 1234 5678 9012" in out and "[TELEFON" not in out


def test_staff_deal_context_redacts_free_text() -> None:
    deal = {
        "title": "Ali +998901234567 obyekti",
        "next_step": "ali@example.test ga smeta",
        "amount": "1234567890.00",
        "currency": "USD",
        "stage_kind": "open",
        "notes": "kerak emas",
    }
    out = ai.staff_deal_context(deal)
    assert "+998901234567" not in out["title"] and "[TELEFON]" in out["title"]
    assert "ali@example.test" not in out["next_step"]
    assert out["amount"] == "1234567890.00"  # raqamli maydon o'zgarmaydi
    assert "notes" not in out and "profit_amount" not in out


# --- 2. Haftalik xulosa: marja bilan qurilgan — faqat `finance.view_margin` egasiga ---


async def test_weekly_insight_hidden_from_admin_without_margin(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    _, admin_email = await add_staff(company, ["admin"])
    admin, _ = await login_with_2fa(client, admin_email)
    llm.set_backend(None)
    async with db_context(tenant_id=company.tenant_id) as session:
        await handlers.weekly_summary(session, company.tenant_id, force=True)

    listed = (await client.get(f"{API}/insights", headers=owner)).json()
    weekly = [i for i in listed if i["kind"] == "weekly_summary"]
    assert weekly, listed
    insight_id = weekly[0]["id"]
    assert (await client.get(f"{API}/insights/{insight_id}", headers=owner)).status_code == 200

    admin_list = await client.get(f"{API}/insights", headers=admin)
    assert admin_list.status_code == 200
    assert all(i["kind"] != "weekly_summary" for i in admin_list.json())
    filtered = await client.get(f"{API}/insights", headers=admin, params={"kind": "weekly_summary"})
    assert filtered.status_code == 200 and filtered.json() == []
    denied = await client.get(f"{API}/insights/{insight_id}", headers=admin)
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "finance.margin_forbidden"


# --- 3. Fayllar: bog'langan yozuvning ruxsat doirasi (`own`/`team`) qo'llanadi ---


async def _upload(client: httpx.AsyncClient, headers: dict[str, str], purpose: str) -> Any:
    response = await client.post(
        f"{API}/files",
        headers=headers,
        data={"purpose": purpose},
        files={"file": ("hujjat.png", PNG, "image/png")},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_file_access_respects_record_scope(client: httpx.AsyncClient) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    _, email_a = await add_staff(company, ["manager"])
    _, email_b = await add_staff(company, ["manager"])
    manager_a = await login_staff(client, email_a)
    manager_b = await login_staff(client, email_b)

    # B o'z bitimiga shartnoma faylini biriktiradi.
    attached = await _upload(client, manager_b, "contract")
    deal = await client.post(f"{API}/deals", headers=manager_b, json={"title": "B bitimi"})
    assert deal.status_code == 201, deal.text
    contract = await client.post(
        f"{API}/contracts",
        headers=manager_b,
        json={
            "deal_id": deal.json()["id"],
            "amount": "1000.00",
            "currency": "USD",
            "file_key": attached["key"],
        },
    )
    assert contract.status_code == 201, contract.text

    by_key = {"key": attached["key"]}
    # A — boshqa menejer: deals.manage (own) bor, lekin bitim uniki emas.
    assert (
        await client.get(f"{API}/files-by-key", headers=manager_a, params=by_key)
    ).status_code == 403
    assert (await client.get(f"{API}/files/{attached['id']}", headers=manager_a)).status_code == 403
    # B (bitim egasi) va kompaniya egasi (`all`) ochadi.
    assert (
        await client.get(f"{API}/files-by-key", headers=manager_b, params=by_key)
    ).status_code == 200
    assert (await client.get(f"{API}/files/{attached['id']}", headers=owner)).status_code == 200

    # Hech qayerga bog'lanmagan fayl: yuklagan xodim va `all` doiralilar ko'radi, boshqasi yo'q.
    loose = await _upload(client, manager_b, "document")
    assert (await client.get(f"{API}/files/{loose['id']}", headers=manager_a)).status_code == 403
    assert (await client.get(f"{API}/files/{loose['id']}", headers=manager_b)).status_code == 200
    assert (await client.get(f"{API}/files/{loose['id']}", headers=owner)).status_code == 200
