"""Tenant "bugun"i: server UTC'da, biznes sanasi tenant zonasida (CLAUDE.md 12)."""

from datetime import UTC, date, datetime, timedelta, timezone

from platform_core.timeutil import DEFAULT_TIMEZONE, local_date, tenant_today


def test_late_utc_evening_is_next_day_in_tashkent() -> None:
    # 23:30 UTC = ertasi kuni 04:30 Toshkent (UTC+5).
    now = datetime(2026, 12, 4, 23, 30, tzinfo=UTC)
    assert tenant_today("Asia/Tashkent", now=now) == date(2026, 12, 5)
    assert tenant_today("UTC", now=now) == date(2026, 12, 4)


def test_new_year_starts_earlier_in_tashkent() -> None:
    now = datetime(2026, 12, 31, 19, 0, tzinfo=UTC)
    assert tenant_today("Asia/Tashkent", now=now) == date(2027, 1, 1)


def test_same_day_after_tashkent_midnight_gap() -> None:
    now = datetime(2026, 12, 5, 6, 0, tzinfo=UTC)
    assert tenant_today("Asia/Tashkent", now=now) == date(2026, 12, 5)


def test_naive_moment_is_treated_as_utc() -> None:
    assert local_date(datetime(2026, 12, 4, 23, 30), "Asia/Tashkent") == date(2026, 12, 5)


def test_aware_moment_in_other_zone_is_converted() -> None:
    moment = datetime(2026, 12, 5, 1, 0, tzinfo=timezone(timedelta(hours=9)))  # 16:00 UTC, 4-dek
    assert local_date(moment, "Asia/Tashkent") == date(2026, 12, 4)


def test_empty_or_unknown_zone_falls_back_to_default() -> None:
    now = datetime(2026, 12, 4, 23, 30, tzinfo=UTC)
    expected = tenant_today(DEFAULT_TIMEZONE, now=now)
    assert tenant_today(None, now=now) == expected
    assert tenant_today("", now=now) == expected
    assert tenant_today("Not/AZone", now=now) == expected
