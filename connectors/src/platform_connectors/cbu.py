"""O'zbekiston Markaziy banki valyuta kurslari (ochiq JSON).

https://cbu.uz/uz/arkhiv-kursov-valyut/json/ — har bir valyuta uchun `Rate` (1 birlik so'mda,
`Nominal` hisobga olinadi) va `Date` (DD.MM.YYYY).
"""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from platform_connectors import http

URL = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/"
PROVIDER = "cbu"


async def fetch_rates(currencies: set[str] | None = None) -> list[tuple[str, date, Decimal]]:
    response = await http.request(PROVIDER, "GET", URL)
    body = http.ensure_ok(PROVIDER, response)
    result: list[tuple[str, date, Decimal]] = []
    for item in body if isinstance(body, list) else []:
        code = str(item.get("Ccy", "")).upper()
        if currencies is not None and code not in currencies:
            continue
        try:
            nominal = Decimal(str(item.get("Nominal", "1")) or "1")
            rate = (Decimal(str(item["Rate"])) / nominal).quantize(Decimal("0.000001"))
            day = datetime.strptime(str(item["Date"]), "%d.%m.%Y").date()
        except (KeyError, ValueError, ArithmeticError):
            continue
        if rate > 0:
            result.append((code, day, rate))
    return result
