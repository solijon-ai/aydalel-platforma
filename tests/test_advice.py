"""Ekran tavsiyalari ("raqam + sabab + tavsiya"): qoidalar, ruxsatlar va marja kesilishi."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import uuid4

from sqlalchemy import update

from platform_core.analytics.metrics import Bucket, Period, Report
from platform_core.db.session import db_context
from platform_core.models.crm import Deal, Notification
from platform_core.services import advice, dashboard, notifications
from platform_core.services.finance import DebtRow
from platform_core.timeutil import DEFAULT_TIMEZONE, tenant_today
from tests.helpers import API, add_staff, login_owner, login_staff, make_company
from tests.test_finance import _won_deal


def _report(**buckets: Bucket) -> Report:
    now = datetime.now(UTC)
    report = Report(period=Period(now - timedelta(days=30), now, "custom"), currency="USD")
    report.by_source = {uuid4(): b for b in buckets.values()}
    return report


def _codes(items: list[dict[str, Any]]) -> list[str]:
    return [i["code"] for i in items]


# --- Sof qoidalar ------------------------------------------------------------------------------


def test_kpi_advice_behind_plan_and_conversion() -> None:
    rows = [
        {
            "name": "Ali",
            "plan": {"leads": "10", "revenue": "1000"},
            "fact": {"leads": "6", "revenue": "100"},
            "forecast": {"leads": "12", "revenue": "200"},
        },
        {
            "name": "Vali",
            "plan": {"leads": "10", "revenue": "1000"},
            "fact": {"leads": "2", "revenue": "500"},
            "forecast": {"leads": "4", "revenue": "1200"},
        },
    ]
    items = advice.kpi_advice(rows)
    by_code = {i["code"]: i for i in items}
    # Ali: so'rov yetarli, sotuv yo'q → konversiya muammosi.
    assert by_code["kpi_low_conversion"]["params"]["name"] == "Ali"
    assert by_code["kpi_low_conversion"]["severity"] == "high"
    # Vali: sotuv bor, so'rov kam → so'rov oqimi.
    assert by_code["kpi_behind_leads"]["params"]["name"] == "Vali"
    assert by_code["kpi_team_behind"]["params"]["gap"] == "600.00"
    assert by_code["kpi_leader"]["params"]["name"] == "Vali"
    # Jiddiylik bo'yicha saralangan.
    order = {"high": 0, "medium": 1, "low": 2}
    assert [order[i["severity"]] for i in items] == sorted(order[i["severity"]] for i in items)


def test_kpi_advice_without_plans() -> None:
    rows = [{"name": "A", "plan": {}, "fact": {"leads": "1"}, "forecast": {"leads": "2"}}]
    assert _codes(advice.kpi_advice(rows)) == ["kpi_no_plan"]
    assert advice.kpi_advice([]) == []


def test_funnel_advice_bottleneck_cash_speed_and_margin() -> None:
    funnel = {
        "stages": [
            {"code": "leads", "count": 20, "rate": None},
            {"code": "scheduled", "count": 15, "rate": "0.7500"},
            {"code": "held", "count": 12, "rate": "0.8000"},
            {"code": "offered", "count": 2, "rate": "0.1667"},
            {"code": "won", "count": 1, "rate": "0.5000"},
        ],
        "cash_collected": "0.2000",
        "bottleneck": "offered",
    }
    report = _report()
    report.avg_speed_to_lead_minutes = 30
    report.lost_by_category = {"money": 4, "time": 1}
    report.totals = Bucket(gross=Decimal("1000"), profit=Decimal("50"))
    items = advice.funnel_advice(funnel, report, show_margin=True, speed_limit_minutes=5)
    codes = _codes(items)
    assert {"funnel_offered", "funnel_low_cash", "funnel_slow_lead", "funnel_top_objection"} <= set(
        codes
    )
    offered = next(i for i in items if i["code"] == "funnel_offered")
    assert offered["severity"] == "high" and offered["params"]["entered"] == 12
    assert "funnel_low_margin" in codes
    # Marja ruxsatisiz — marjaga oid tavsiya umuman yo'q.
    hidden = advice.funnel_advice(funnel, report, show_margin=False, speed_limit_minutes=5)
    assert "funnel_low_margin" not in _codes(hidden)


def test_funnel_advice_too_few_leads() -> None:
    funnel = {"stages": [{"code": "leads", "count": 2, "rate": None}], "bottleneck": None}
    items = advice.funnel_advice(funnel, _report(), show_margin=False, speed_limit_minutes=5)
    assert _codes(items) == ["funnel_too_few"]


def test_funnel_conclusion_needs_enough_leads() -> None:
    # 3 ta so'rovda "tor joy" chiqarilmaydi — faqat "ma'lumot kam" eslatmasi.
    funnel = {
        "stages": [
            {"code": "leads", "count": 3, "rate": None},
            {"code": "scheduled", "count": 1, "rate": "0.3333"},
        ],
        "bottleneck": "scheduled",
    }
    items = advice.funnel_advice(funnel, _report(), show_margin=False, speed_limit_minutes=5)
    assert _codes(items) == ["funnel_too_few"]
    assert items[0]["params"]["min"] == advice.FUNNEL_MIN_LEADS == 20


def test_speed_to_lead_rule_is_shared() -> None:
    assert advice.speed_to_lead_severity(None, 5, 15) is None
    assert advice.speed_to_lead_severity(5, 5, 15) is None
    assert advice.speed_to_lead_severity(10, 5, 15) == "medium"
    assert advice.speed_to_lead_severity(12254, 5, 15) == "high"
    # Rahbar me'yori berilmasa — 3 barobari.
    assert advice.speed_to_lead_severity(16, 5) == "high"


def test_director_recommendations_include_report_screen_rules() -> None:
    """Hisobotlar ekrani "Muhim" desa, direktor ekrani "hammasi joyida" demasligi kerak."""
    report = _report()
    report.avg_speed_to_lead_minutes = 12254
    funnel = {"stages": [{"code": "leads", "count": 3, "rate": None}], "bottleneck": None}
    funnel_items = advice.funnel_advice(
        funnel, report, show_margin=False, speed_limit_minutes=5, speed_escalate_minutes=15
    )
    assert next(i for i in funnel_items if i["code"] == "funnel_slow_lead")["severity"] == "high"
    tips = dashboard.recommendations(
        report,
        _report(),
        sla_minutes=15,
        overdue_base=Decimal(0),
        sources={},
        funnel_items=funnel_items,
        unassigned_open=4,
    )
    codes = _codes(tips)
    assert codes[0] == "funnel_slow_lead" and "deals_no_owner" in codes
    assert "funnel_too_few" not in codes
    slow = tips[0]
    assert dashboard.tip_text(slow, "uz", "what") == (
        "So'rovga javob sekin: o'rtacha 8 kun 12 soat (me'yor 5 daq)"
    )
    assert "4" in dashboard.tip_text(tips[1], "ru", "what")


def test_notification_amounts_are_formatted_per_reader() -> None:
    note = Notification(
        kind="tender.new",
        title_key="notify.tender_new",
        params={
            "title": "Plitka",
            "amount": "660000.0",
            "currency": "UZS",
            "score": "7",
            "region": "Navoiy",
            "deadline": "2026-12-15",
        },
    )
    text = notifications.render(note, "uz")
    assert "660 000 UZS" in text and "15.12.2026" in text and "660000.0" not in text
    assert "660,000 UZS" in notifications.render(note, "en")


def test_campaign_advice_cpl_and_roas() -> None:
    good = Bucket(leads=10, won=3, spend=Decimal("100"), profit=Decimal("500"))
    costly = Bucket(leads=2, won=0, spend=Decimal("100"), profit=Decimal("0"))
    dead = Bucket(leads=0, spend=Decimal("50"))
    report = _report()
    names = {}
    for name, bucket in (("Yaxshi", good), ("Qimmat", costly), ("O'lik", dead)):
        sid = uuid4()
        report.by_source[sid] = bucket
        names[sid] = name

    with_margin = advice.campaign_advice(report, names=names, show_margin=True)
    by_name = {i["params"]["name"]: i for i in with_margin}
    assert by_name["O'lik"]["code"] == "campaign_no_leads"
    assert by_name["Qimmat"]["code"] == "campaign_low_roas"
    assert by_name["Yaxshi"]["code"] == "campaign_scale"

    without = advice.campaign_advice(report, names=names, show_margin=False)
    assert all("roas" not in i["params"] and "avg_roas" not in i["params"] for i in without)
    assert not {"campaign_low_roas", "campaign_scale"} & set(_codes(without))
    by_name = {i["params"]["name"]: i for i in without}
    assert by_name["Qimmat"]["code"] == "campaign_high_cpl"
    assert by_name["Yaxshi"]["code"] == "campaign_cheap_leads"

    assert _codes(advice.campaign_advice(_report(), names={}, show_margin=True)) == [
        "campaign_no_spend"
    ]


def test_debts_advice_buckets_and_concentration() -> None:
    def row(name: str, overdue: str, days: int, bucket: str) -> DebtRow:
        return DebtRow(uuid4(), name, Decimal(overdue) + 10, Decimal(overdue), days, bucket)

    rows = [
        row("Katta", "900", 75, "60_plus"),
        row("O'rta", "100", 40, "31_60"),
        row("Kichik", "50", 5, "0_30"),
    ]
    items = advice.debts_advice(rows)
    by_code = {i["code"]: i for i in items}
    assert by_code["debts_60_plus"]["params"] == {"amount": "900.00", "count": 1}
    assert by_code["debts_60_plus"]["severity"] == "high"
    assert by_code["debts_concentration"]["params"]["name"] == "Katta"
    assert by_code["debts_call_list"]["params"]["names"].startswith("Katta")
    current = [DebtRow(uuid4(), "A", Decimal("100"), Decimal("0"), 0, "current")]
    assert _codes(advice.debts_advice(current)) == ["debts_all_current"]
    assert advice.debts_advice([]) == []


def test_merge_kinds_settings_playbooks_and_used() -> None:
    kinds = advice.merge_kinds(
        {"student": {"uz": "O'quvchi", "ru": "Ученик"}},
        [["parent", "export"], ["student"]],
        ["walk_in", None, "parent"],
    )
    assert [k["code"] for k in kinds] == ["student", "parent", "walk_in"]
    assert kinds[0]["name"] == {"uz": "O'quvchi", "ru": "Ученик"}
    assert advice.merge_kinds(["a", {"code": "b", "name": {"uz": "B"}}], [], [])[1]["name"] == {
        "uz": "B"
    }


# --- API: ruxsatlar va marja -------------------------------------------------------------------


async def test_advice_permissions_and_margin(client_factory: Any) -> None:
    company = await make_company()
    manager, manager_email = await add_staff(company, ["manager"], name="Menejer")
    _, head_email = await add_staff(company, ["sales_head"], name="Rahbar")
    today = tenant_today(DEFAULT_TIMEZONE)
    period = {"start": (today - timedelta(days=30)).isoformat(), "end": today.isoformat()}
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        # Faqat foyda rejasi: egasi ko'radi, marja ruxsatisiz rahbar — umuman ko'rmaydi.
        plan = await client.post(
            f"{API}/kpi-plans",
            headers=owner,
            json={
                "period": today.isoformat(),
                "membership_id": str(manager.id),
                "metric": "profit",
                "target": "1000",
            },
        )
        assert plan.status_code == 201, plan.text
        contact = (
            await client.post(
                f"{API}/contacts",
                headers=owner,
                json={"full_name": "Qarzdor", "phone": "+998901234111"},
            )
        ).json()
        deal = await _won_deal(client, owner, amount="500", contact_id=contact["id"])
    async with client_factory() as client:
        # Menejerning shu oydagi so'rovi — KPI reytingida qatori bo'lishi uchun.
        mgr = await login_staff(client, manager_email)
        created = await client.post(f"{API}/deals", headers=mgr, json={"title": "So'rov"})
        assert created.status_code == 201, created.text
    async with db_context(tenant_id=company.tenant_id) as session:
        await session.execute(
            update(Deal)
            .where(Deal.id == deal["id"])
            .values(won_at=datetime.now(UTC) - timedelta(days=100))
        )
    async with client_factory() as client:
        kpi = await client.get(f"{API}/advice/kpi", headers=owner)
        assert kpi.status_code == 200, kpi.text
        behind = [i for i in kpi.json()["items"] if i["params"].get("metric") == "profit"]
        assert behind and behind[0]["params"]["name"] == "Menejer"

        for path, params in (
            ("reports", period),
            ("campaigns", period),
            ("debts", None),
        ):
            response = await client.get(f"{API}/advice/{path}", headers=owner, params=params)
            assert response.status_code == 200, response.text
            assert response.json()["currency"] == "USD"
        debts = (await client.get(f"{API}/advice/debts", headers=owner)).json()
        assert "debts_60_plus" in _codes(debts["items"])

        kinds = await client.get(f"{API}/meta/contact-kinds", headers=owner)
        assert kinds.status_code == 200
        assert {"builder", "private"} <= {k["code"] for k in kinds.json()}
        assert "export" not in {k["code"] for k in kinds.json()}

    async with client_factory() as client:
        head = await login_staff(client, head_email)
        kpi = await client.get(f"{API}/advice/kpi", headers=head)
        assert kpi.status_code == 200
        assert "profit" not in kpi.text
        assert _codes(kpi.json()["items"]) == ["kpi_no_plan"]
        campaigns = await client.get(f"{API}/advice/campaigns", headers=head, params=period)
        assert campaigns.status_code == 200
        assert "roas" not in campaigns.text

    async with client_factory() as client:
        mgr = await login_staff(client, manager_email)
        for path, params in (("reports", period), ("campaigns", period), ("debts", None)):
            response = await client.get(f"{API}/advice/{path}", headers=mgr, params=params)
            assert response.status_code == 403, path
        assert (await client.get(f"{API}/advice/kpi", headers=mgr)).status_code == 200
        assert (await client.get(f"{API}/meta/contact-kinds", headers=mgr)).status_code == 200


async def test_contact_kinds_follow_template(client_factory: Any) -> None:
    company = await make_company("services")
    async with client_factory() as client:
        owner, _ = await login_owner(client, company)
        await client.post(
            f"{API}/contacts",
            headers=owner,
            json={"full_name": "O'quvchi", "phone": "+998901234222", "kind": "student"},
        )
        kinds = {
            k["code"] for k in (await client.get(f"{API}/meta/contact-kinds", headers=owner)).json()
        }
    assert "student" in kinds
    assert not {"builder", "importer", "distributor"} & kinds
