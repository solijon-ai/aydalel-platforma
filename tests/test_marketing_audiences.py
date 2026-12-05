"""Marketing: Meta Custom Audiences (7.16 "sotuv → marketing aylanmasi") va reels statistikasi.

- auditoriyaga faqat marketing roziligi bor (karta belgisi + `consents` dagi oxirgi yozuv),
  o'chirilmagan mijozlar kiradi; telefon/email Meta qoidasi bo'yicha normallashtirib xeshlanadi;
- tarkib o'zgarmasa so'rov ketmaydi, o'zgarsa `usersreplace`, bo'shasa — Meta'dan o'chiriladi;
- qo'lda sinxronlash: ruxsat, outbox → worker, audit; tenantlar ajratilgan;
- Instagram insights: yozib olingan javoblar (tests/fixtures/meta) bo'yicha parsing.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from platform_connectors import meta
from platform_core.db.session import db_context
from platform_core.models.ads import AdAudience, Consent
from platform_core.models.crm import Contact
from platform_core.models.marketing import ContentItem, ContentStatsDaily
from platform_core.services import outbox
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from platform_workers import handlers
from tests.conftest import FakeHttp
from tests.helpers import (
    API,
    Company,
    add_staff,
    audit_actions,
    login_owner,
    login_staff,
    make_company,
)

FIXTURES = Path(__file__).parent / "fixtures" / "meta"


def _fixture(name: str) -> Any:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


# --- Normallashtirish (Meta hujjatidagi namunalar) ---


def test_normalization_matches_meta_examples() -> None:
    assert meta.hash_identifier(" Mary@Example.com ") == (
        "f1904cf1a9d73a55fa5de0ac823c4403ded71afd4c3248d00bdcd0866552bb79"
    )
    assert meta.normalize_phone("+1 (555) 987-6543") == "15559876543"
    assert meta.audience_row(None, "+1 (555) 987-6543") == [
        "",
        "1ef970831d7963307784fa8688e8fce101a15685d62aa765fed23f3a2c576a4e",
    ]
    assert meta.normalize_phone("00998 90 123 45 67") == "998901234567"
    assert meta.normalize_email("no-at-sign") is None
    assert meta.audience_row(None, "12") is None
    assert meta.session_id_for("a") == meta.session_id_for("a") > 0
    assert meta.session_id_for("a") != meta.session_id_for("b")
    assert meta.session_id_for("a") < 2**63


def test_api_versions_are_single_supported_constants() -> None:
    from platform_connectors import google_ads

    assert meta.GRAPH.endswith(f"graph.facebook.com/{meta.GRAPH_VERSION}")
    assert int(meta.GRAPH_VERSION.removeprefix("v").split(".")[0]) >= 25
    assert google_ads.API.endswith(f"/{google_ads.API_VERSION}")
    assert int(google_ads.API_VERSION.removeprefix("v")) >= 23


# --- Instagram insights parsing (yozib olingan javoblar) ---


def test_parse_reels_insights_fixture() -> None:
    media = _fixture("ig_media.json")["data"][0]
    metrics = meta.parse_insights(_fixture("ig_insights_reels.json"))
    assert metrics["reels_skip_rate"] == Decimal("42.5")
    insight = meta.media_insight_from(media, metrics)
    assert insight.product_type == "REELS"
    assert (insight.views, insight.reach, insight.saves, insight.shares) == (12000, 9100, 140, 85)
    assert (insight.likes, insight.comments) == (310, 42)
    assert insight.avg_watch_time_ms == 6400
    assert insight.total_watch_time_ms == 76_800_000
    assert insight.skip_rate == Decimal("42.50")
    assert insight.retention_3s == Decimal("57.50")
    assert insight.published_at == datetime(2026, 11, 20, 9, 15, tzinfo=UTC)


def test_parse_feed_insights_and_garbage() -> None:
    media = _fixture("ig_media.json")["data"][1]
    insight = meta.media_insight_from(media, meta.parse_insights(_fixture("ig_insights_feed.json")))
    assert insight.profile_visits == 33
    assert insight.avg_watch_time_ms is None and insight.retention_3s is None
    assert meta.parse_insights({"data": [{"name": "x", "values": [{"value": {"a": 1}}]}]}) == {}
    assert meta.parse_insights(
        {"data": [{"name": "views", "values": [], "total_value": {"value": 7}}]}
    ) == {"views": Decimal(7)}


async def test_sync_content_stores_reels_metrics(
    client: httpx.AsyncClient, fake_http: FakeHttp
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "instagram",
            "name": "IG",
            "settings": {"ig_user_id": "IGU1"},
            "secret": json.dumps({"access_token": "tok"}),
        },
    )
    fake_http.on("/IGU1/media", _fixture("ig_media.json"))
    fake_http.on("17900000000000001/insights", _fixture("ig_insights_reels.json"))
    fake_http.on("17900000000000002/insights", _fixture("ig_insights_feed.json"))

    def newest(request: httpx.Request) -> httpx.Response:
        if "reels_skip_rate" in str(request.url):
            return httpx.Response(400, json=_fixture("ig_insights_unsupported.json"))
        return httpx.Response(200, json=_fixture("ig_insights_reels_base.json"))

    fake_http.on("17900000000000003/insights", newest)
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_content(session, company.tenant_id) == 3

    # Reels uchun reels metrikalari, oddiy post uchun — FEED metrikalari so'ralgan.
    reels_req = fake_http.sent("17900000000000001/insights")[0]
    feed_req = fake_http.sent("17900000000000002/insights")[0]
    assert "ig_reels_avg_watch_time" in reels_req.url.params["metric"]
    assert "profile_visits" not in reels_req.url.params["metric"]
    assert "reels_skip_rate" not in feed_req.url.params["metric"]
    for deprecated in ("plays", "clips_replays_count", "impressions"):
        for request in fake_http.sent("/insights"):
            assert deprecated not in request.url.params["metric"].split(",")
    assert all(f"/{meta.GRAPH_VERSION}/" in str(r.url) for r in fake_http.sent("graph.facebook"))
    assert len(fake_http.sent("17900000000000003/insights")) == 2  # qayta — asosiy metrikalar

    async with db_context(tenant_id=company.tenant_id) as session:
        items = {i.external_id: i for i in (await session.scalars(select(ContentItem))).all()}
        stats = {s.content_id: s for s in (await session.scalars(select(ContentStatsDaily))).all()}
        reel = items["17900000000000001"]
        reel.duration_sec = 15
    s1 = stats[reel.id]
    assert (s1.avg_watch_time_ms, s1.skip_rate, s1.retention_3s) == (
        6400,
        Decimal("42.50"),
        Decimal("57.50"),
    )
    assert stats[items["17900000000000002"].id].profile_visits == 33
    assert stats[items["17900000000000003"].id].views == 150

    today = tenant_today(DEFAULT_TIMEZONE)
    report = await client.get(
        f"{API}/analytics/content",
        headers=owner,
        params={"start": (today - timedelta(days=1)).isoformat(), "end": today.isoformat()},
    )
    assert report.status_code == 200, report.text
    row = next(r for r in report.json()["items"] if r["content_id"] == str(reel.id))
    assert Decimal(row["retention_3s"]) == Decimal("57.50")
    assert Decimal(row["avg_watch_time_sec"]) == Decimal("6.40")
    assert Decimal(row["avg_view_pct"]) == Decimal("42.67")  # 6,4 s / 15 s
    assert row["reach"] == 9100 and row["saves"] == 140


# --- Custom Audiences ---


async def _meta_setup(
    client: httpx.AsyncClient, owner: dict[str, str], *, send_pii: bool = True
) -> str:
    integration = await client.post(
        f"{API}/integrations",
        headers=owner,
        json={
            "kind": "meta_ads",
            "name": "Meta Ads",
            "settings": {"send_pii": send_pii},
            "secret": json.dumps({"access_token": "ads-token"}),
        },
    )
    assert integration.status_code == 201, integration.text
    account = await client.post(
        f"{API}/ad-accounts",
        headers=owner,
        json={
            "platform": "meta",
            "external_id": "act_77",
            "name": "Meta",
            "currency": "USD",
            "integration_id": integration.json()["id"],
        },
    )
    assert account.status_code == 201, account.text
    return str(account.json()["id"])


async def _contact(
    company: Company,
    name: str,
    *,
    phone: str | None = None,
    email: str | None = None,
    flag: bool = True,
    consents: tuple[bool, ...] = (True,),
    purchases: int = 1,
    profit: str = "100",
    status: str = "active",
    deleted: bool = False,
) -> UUID:
    async with db_context(tenant_id=company.tenant_id) as session:
        contact = Contact(
            tenant_id=company.tenant_id,
            full_name=name,
            phone=phone,
            email=email,
            consent_marketing=flag,
            purchase_count=purchases,
            lifetime_profit_base=Decimal(profit),
            retention_status=status,
            deleted_at=datetime.now(UTC) if deleted else None,
        )
        session.add(contact)
        await session.flush()
        start = datetime.now(UTC) - timedelta(days=10)
        for i, granted in enumerate(consents):
            session.add(
                Consent(
                    tenant_id=company.tenant_id,
                    contact_id=contact.id,
                    purpose="marketing",
                    granted=granted,
                    source="test",
                    created_at=start + timedelta(days=i),
                )
            )
        return contact.id


def _uploads(fake_http: FakeHttp, fragment: str) -> list[dict[str, Any]]:
    return [json.loads(r.content) for r in fake_http.sent(fragment) if r.method == "POST"]


async def test_buyers_audience_only_consented_and_replaced_on_change(
    client: httpx.AsyncClient, fake_http: FakeHttp
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    account_id = await _meta_setup(client, owner)
    await _contact(company, "Rozi", phone="+998901112233", email="ali@mail.uz")
    await _contact(company, "Qaytarib oldi", phone="+998901112244", consents=(True, False))
    await _contact(company, "Belgisiz", phone="+998901112255", flag=False)
    await _contact(company, "Yozuvsiz", phone="+998901112266", consents=())
    await _contact(company, "O'chirilgan", phone="+998901112277", deleted=True)
    await _contact(company, "Lead", phone="+998901112288", purchases=0)

    created = await client.post(
        f"{API}/ad-audiences",
        headers=owner,
        json={"ad_account_id": account_id, "kind": "buyers", "name": "Xaridorlar"},
    )
    assert created.status_code == 201, created.text
    audience_id = created.json()["id"]
    assert created.json()["status"] == "new"

    fake_http.on("/AUD1", {"success": True})  # DELETE (oxirgi qo'shilgan marshrut birinchi)
    fake_http.on("/act_77/customaudiences", {"id": "AUD1"})
    fake_http.on("/AUD1/users", {"audience_id": "AUD1", "num_received": 1})
    fake_http.on("/AUD1/usersreplace", {"audience_id": "AUD1", "num_received": 2})
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 1

    create_body = _uploads(fake_http, "/act_77/customaudiences")[0]
    assert create_body["subtype"] == "CUSTOM"
    assert create_body["customer_file_source"] == "USER_PROVIDED_ONLY"
    upload = _uploads(fake_http, "/AUD1/users")[0]
    assert upload["payload"]["schema"] == ["EMAIL", "PHONE"]
    assert upload["payload"]["data"] == [[_sha("ali@mail.uz"), _sha("998901112233")]]
    first_session = upload["session"]["session_id"]
    assert upload["session"]["batch_seq"] == 1 and upload["session"]["last_batch_flag"] is True
    # Token so'rov manzilida emas, sarlavhada.
    assert all("ads-token" not in str(r.url) for r in fake_http.requests)
    body = json.dumps(upload)
    assert "998901112233" not in body and "ali@mail.uz" not in body  # faqat xesh

    stored = (await client.get(f"{API}/ad-audiences/{audience_id}", headers=owner)).json()
    assert stored["status"] == "synced" and stored["member_count"] == 1
    assert stored["external_id"] == "AUD1"

    # Tarkib o'zgarmadi — Meta'ga hech narsa ketmaydi.
    before = len(fake_http.requests)
    async with db_context(tenant_id=company.tenant_id) as session:
        await handlers.sync_audiences(session, company.tenant_id)
    assert len(fake_http.requests) == before

    # Yangi rozi xaridor → to'liq almashtirish (usersreplace), boshqa sessiya.
    await _contact(company, "Yangi", email="new@mail.uz")
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 2
    replace = _uploads(fake_http, "/AUD1/usersreplace")[0]
    assert len(replace["payload"]["data"]) == 2
    assert replace["session"]["session_id"] != first_session

    # Hamma rozilikni qaytarib oldi (GDPR) → auditoriya Meta'dan o'chiriladi.
    async with db_context(tenant_id=company.tenant_id) as session:
        for contact in (await session.scalars(select(Contact))).all():
            contact.consent_marketing = False
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 0
    assert [r.method for r in fake_http.sent("/AUD1") if r.method == "DELETE"] == ["DELETE"]
    stored = (await client.get(f"{API}/ad-audiences/{audience_id}", headers=owner)).json()
    assert stored["status"] == "empty" and stored["external_id"] is None
    assert stored["member_count"] == 0
    assert await audit_actions(company.tenant_id, "ad_audience.synced")


async def test_high_ltv_seed_and_lookalike(client: httpx.AsyncClient, fake_http: FakeHttp) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    account_id = await _meta_setup(client, owner)
    for i, profit in enumerate(("900", "500", "100", "50", "10")):
        await _contact(company, f"X{i}", phone=f"+99890000000{i}", profit=profit)
    incomplete = await client.post(
        f"{API}/ad-audiences",
        headers=owner,
        json={
            "ad_account_id": account_id,
            "kind": "high_ltv",
            "name": "LTV",
            "lookalike_country": "UZ",
        },
    )
    assert incomplete.status_code == 422
    created = await client.post(
        f"{API}/ad-audiences",
        headers=owner,
        json={
            "ad_account_id": account_id,
            "kind": "high_ltv",
            "name": "Eng foydali",
            "top_pct": 40,
            "lookalike_country": "UZ",
            "lookalike_ratio": "0.02",
        },
    )
    assert created.status_code == 201, created.text

    def create(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        return httpx.Response(
            200, json={"id": "LAL1" if body["subtype"] == "LOOKALIKE" else "SEED1"}
        )

    fake_http.on("/act_77/customaudiences", create)
    fake_http.on("/SEED1/users", {"num_received": 2})
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 2
    data = _uploads(fake_http, "/SEED1/users")[0]["payload"]["data"]
    assert sorted(row[1] for row in data) == sorted(
        [_sha("998900000000"), _sha("998900000001")]
    )  # 5 tadan eng foydali 40% = 2
    lookalike = next(
        b for b in _uploads(fake_http, "/act_77/customaudiences") if b["subtype"] == "LOOKALIKE"
    )
    assert lookalike["origin_audience_id"] == "SEED1"
    assert json.loads(lookalike["lookalike_spec"]) == {"country": "UZ", "ratio": 0.02}
    stored = (await client.get(f"{API}/ad-audiences/{created.json()['id']}", headers=owner)).json()
    assert stored["lookalike_external_id"] == "LAL1"


async def test_manual_sync_permission_outbox_and_pii_switch(
    client: httpx.AsyncClient, fake_http: FakeHttp, worker_engine: AsyncEngine
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    account_id = await _meta_setup(client, owner, send_pii=False)
    await _contact(company, "Rozi", phone="+998901234567", status="at_risk")
    audience = (
        await client.post(
            f"{API}/ad-audiences",
            headers=owner,
            json={"ad_account_id": account_id, "kind": "at_risk", "name": "Xavf ostida"},
        )
    ).json()
    _, manager_email = await add_staff(company, ["manager"])
    manager = await login_staff(client, manager_email)
    denied = await client.post(f"{API}/ad-audiences/{audience['id']}/sync", headers=manager)
    assert denied.status_code == 403

    _, marketer_email = await add_staff(company, ["marketer"])
    marketer = await login_staff(client, marketer_email)
    queued = await client.post(f"{API}/ad-audiences/{audience['id']}/sync", headers=marketer)
    assert queued.status_code == 202, queued.text
    assert queued.json()["status"] == "syncing"
    assert await audit_actions(company.tenant_id, "ad_audience.sync_requested")

    # `send_pii` o'chiq — ro'yxat Meta'ga ketmaydi.
    await outbox.relay_all(worker_engine)
    assert not fake_http.sent("graph.facebook.com")
    stored = (await client.get(f"{API}/ad-audiences/{audience['id']}", headers=owner)).json()
    assert stored["status"] == "failed" and stored["last_error"] == "pii_disabled"


async def test_meta_busy_marks_failed_and_retries_with_new_session(
    client: httpx.AsyncClient, fake_http: FakeHttp
) -> None:
    company = await make_company()
    owner, _ = await login_owner(client, company)
    account_id = await _meta_setup(client, owner)
    await _contact(company, "Rozi", phone="+998901234567")
    await client.post(
        f"{API}/ad-audiences",
        headers=owner,
        json={"ad_account_id": account_id, "kind": "buyers", "name": "X"},
    )
    fake_http.on("/act_77/customaudiences", {"id": "AUD9"})
    fake_http.on(
        "/AUD9/users",
        lambda _r: httpx.Response(
            400, json={"error": {"code": 2650, "error_subcode": 1870145, "message": "busy"}}
        ),
    )
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 0
        audience = (await session.scalars(select(AdAudience))).one()
        assert audience.status == "failed" and audience.last_error == "audience_busy"
        failed_session = audience.last_session_id

    fake_http.on("/AUD9/usersreplace", {"num_received": 1})
    async with db_context(tenant_id=company.tenant_id) as session:
        assert await handlers.sync_audiences(session, company.tenant_id) == 1
        audience = (await session.scalars(select(AdAudience))).one()
        assert audience.status == "synced" and audience.last_session_id != failed_session


async def test_audiences_are_tenant_isolated(client: httpx.AsyncClient) -> None:
    company_a = await make_company()
    company_b = await make_company()
    owner_a, _ = await login_owner(client, company_a)
    account_id = await _meta_setup(client, owner_a)
    audience = (
        await client.post(
            f"{API}/ad-audiences",
            headers=owner_a,
            json={"ad_account_id": account_id, "kind": "buyers", "name": "A"},
        )
    ).json()
    owner_b, _ = await login_owner(client, company_b)
    assert (
        await client.get(f"{API}/ad-audiences/{audience['id']}", headers=owner_b)
    ).status_code == 404
    listed = await client.get(f"{API}/ad-audiences", headers=owner_b)
    assert listed.json()["items"] == []
    sync = await client.post(f"{API}/ad-audiences/{audience['id']}/sync", headers=owner_b)
    assert sync.status_code == 404
    foreign = await client.post(
        f"{API}/ad-audiences",
        headers=owner_b,
        json={"ad_account_id": account_id, "kind": "buyers", "name": "B"},
    )
    assert foreign.status_code == 422  # boshqa kompaniyaning reklama akkaunti

    async with db_context(tenant_id=company_b.tenant_id) as session:
        assert (await session.scalars(select(AdAudience))).all() == []
    with pytest.raises(DBAPIError):  # RLS WITH CHECK: boshqa tenant nomidan yozib bo'lmaydi
        async with db_context(tenant_id=company_b.tenant_id) as session:
            session.add(
                AdAudience(
                    tenant_id=company_a.tenant_id,
                    ad_account_id=UUID(account_id),
                    kind="churned",
                    name="hack",
                )
            )
            await session.flush()
