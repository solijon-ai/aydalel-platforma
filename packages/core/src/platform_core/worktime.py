"""Ish vaqti hisobi: javob tezligi va SLA ish soatlarida o'lchanadi (CLAUDE.md 7.2, 8).

Sozlama (tenant): {"start": "09:00", "end": "18:00", "weekdays": [1..7]} — 1 = dushanba.
"""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo


def _parse(value: str) -> time:
    hours, minutes = value.split(":")
    return time(int(hours), int(minutes))


def work_seconds_between(
    start: datetime, end: datetime, timezone: str, work_hours: dict[str, Any] | None
) -> int:
    """`start` dan `end` gacha bo'lgan ish soniyalari (tenant vaqt zonasida)."""
    if end <= start:
        return 0
    if not work_hours:
        return int((end - start).total_seconds())
    tz = ZoneInfo(timezone)
    day_start = _parse(work_hours.get("start", "09:00"))
    day_end = _parse(work_hours.get("end", "18:00"))
    weekdays = set(work_hours.get("weekdays", [1, 2, 3, 4, 5]))
    local_start, local_end = start.astimezone(tz), end.astimezone(tz)
    total = 0.0
    day = local_start.date()
    while day <= local_end.date():
        if day.isoweekday() in weekdays:
            open_at = datetime.combine(day, day_start, tz)
            close_at = datetime.combine(day, day_end, tz)
            lo, hi = max(open_at, local_start), min(close_at, local_end)
            if hi > lo:
                total += (hi - lo).total_seconds()
        day += timedelta(days=1)
    return int(total)


def is_work_time(moment: datetime, timezone: str, work_hours: dict[str, Any] | None) -> bool:
    if not work_hours:
        return True
    local = moment.astimezone(ZoneInfo(timezone))
    if local.isoweekday() not in set(work_hours.get("weekdays", [1, 2, 3, 4, 5])):
        return False
    return (
        _parse(work_hours.get("start", "09:00"))
        <= local.time()
        < _parse(work_hours.get("end", "18:00"))
    )


def utcnow() -> datetime:
    return datetime.now(UTC)
