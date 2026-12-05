"""Google Ads API (REST): kampaniya bo'yicha kunlik xarajat.

Ulanish siri JSON: {"developer_token", "client_id", "client_secret", "refresh_token",
"login_customer_id"?}. Avval OAuth refresh token → access token, keyin GAQL so'rovi.
"""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from typing import Any

from platform_connectors import http
from platform_connectors.meta import AdSpendRow

TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - manzil, sir emas
# Google Ads API versiyasi — bitta joyda. v17 o'chirilgan (sunset); v26 — 2026-10-14 chiqqan,
# 2027-noyabrgacha qo'llanadi (developers.google.com/google-ads/api/docs/sunset-dates).
API_VERSION = "v26"
API = f"https://googleads.googleapis.com/{API_VERSION}"
PROVIDER = "google_ads"


def credentials(raw: str | None) -> dict[str, str]:
    if not raw:
        return {}
    try:
        value = json.loads(raw)
    except ValueError:
        return {}
    return {k: str(v) for k, v in value.items()} if isinstance(value, dict) else {}


async def access_token(creds: dict[str, str]) -> str:
    response = await http.request(
        PROVIDER,
        "POST",
        TOKEN_URL,
        data={
            "grant_type": "refresh_token",
            "client_id": creds.get("client_id", ""),
            "client_secret": creds.get("client_secret", ""),
            "refresh_token": creds.get("refresh_token", ""),
        },
    )
    body = http.ensure_ok(PROVIDER, response)
    token = body.get("access_token")
    if not token:
        raise http.ConnectorError(PROVIDER, "no_access_token")
    return str(token)


async def fetch_campaign_spend(
    creds: dict[str, str], customer_id: str, since: date, until: date, currency: str
) -> list[AdSpendRow]:
    token = await access_token(creds)
    customer = customer_id.replace("-", "")
    headers = {
        "Authorization": f"Bearer {token}",
        "developer-token": creds.get("developer_token", ""),
    }
    if creds.get("login_customer_id"):
        headers["login-customer-id"] = creds["login_customer_id"].replace("-", "")
    query = (
        "SELECT campaign.id, campaign.name, segments.date, metrics.impressions, "
        "metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign "
        f"WHERE segments.date BETWEEN '{since.isoformat()}' AND '{until.isoformat()}'"
    )
    response = await http.request(
        PROVIDER,
        "POST",
        f"{API}/customers/{customer}/googleAds:searchStream",
        headers=headers,
        json={"query": query},
    )
    chunks: Any = http.ensure_ok(PROVIDER, response)
    rows: list[AdSpendRow] = []
    for chunk in chunks if isinstance(chunks, list) else [chunks]:
        for result in chunk.get("results") or []:
            campaign = result.get("campaign") or {}
            metrics = result.get("metrics") or {}
            rows.append(
                AdSpendRow(
                    campaign_id=str(campaign.get("id")),
                    campaign_name=str(campaign.get("name", "")),
                    day=date.fromisoformat((result.get("segments") or {})["date"]),
                    impressions=int(metrics.get("impressions", 0)),
                    clicks=int(metrics.get("clicks", 0)),
                    spend=(
                        Decimal(int(metrics.get("costMicros", 0))) / Decimal(1_000_000)
                    ).quantize(Decimal("0.01")),
                    currency=currency,
                    leads=int(float(metrics.get("conversions", 0))),
                )
            )
    return rows
