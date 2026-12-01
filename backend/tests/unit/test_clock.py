from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest

import clock


@pytest.fixture
def santiago(monkeypatch):
    zone = ZoneInfo("America/Santiago")
    monkeypatch.setattr(clock, "app_timezone", lambda: zone)
    return zone


class TestAppTimezone:
    def test_uses_app_timezone_when_set(self, monkeypatch):
        class _Settings:
            app_timezone = "Asia/Tokyo"

        monkeypatch.setattr(clock, "get_settings", lambda: _Settings())
        clock.app_timezone.cache_clear()
        try:
            assert str(clock.app_timezone()) == "Asia/Tokyo"
        finally:
            clock.app_timezone.cache_clear()

    def test_falls_back_to_the_tz_env_var(self, monkeypatch):
        monkeypatch.setenv("TZ", "Europe/Berlin")
        assert str(clock._process_timezone()) == "Europe/Berlin"


class TestBoundaries:
    def test_now_is_aware_in_the_app_timezone(self, santiago):
        assert clock.now().tzinfo is santiago

    def test_start_of_day_is_local_midnight(self, santiago):
        start = clock.start_of_day(date(2026, 3, 10))
        assert start == datetime(2026, 3, 10, 0, 0, tzinfo=santiago)
        assert start.utcoffset().total_seconds() == -3 * 3600

    def test_start_of_week_is_monday(self, santiago):
        # 2026-03-12 is a Thursday.
        assert clock.start_of_week(date(2026, 3, 12)) == datetime(2026, 3, 9, tzinfo=santiago)
