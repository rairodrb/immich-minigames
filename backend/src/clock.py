"""The app's single clock. Every "what day/time is it" decision goes through here - never
date.today()/datetime.now() (the process's local zone) or Postgres's now()/date_trunc (the database
session's zone): with those three clocks in different zones, the daily leaderboard reset at one
hour while the daily challenge changed at another.

The zone is settings.app_timezone (APP_TIMEZONE); when unset, the process's own zone, resolved the
way the C library does: the TZ env var, else /etc/localtime, else UTC. Timestamps are stored as
timestamptz, so a boundary computed here (an aware datetime) compares correctly against them
whatever zone the database session happens to use."""

import os
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from config import get_settings


def _process_timezone() -> tzinfo:
    tz_env = os.environ.get("TZ", "").lstrip(":")
    if tz_env:
        try:
            return ZoneInfo(tz_env)
        except (ZoneInfoNotFoundError, ValueError):
            pass
    try:
        with open("/etc/localtime", "rb") as localtime:
            return ZoneInfo.from_file(localtime, key="localtime")
    except OSError:
        return UTC


@lru_cache(maxsize=1)
def app_timezone() -> tzinfo:
    configured = get_settings().app_timezone
    return ZoneInfo(configured) if configured else _process_timezone()


def now() -> datetime:
    """Current instant, aware, in the app's zone."""
    return datetime.now(app_timezone())


def today() -> date:
    """Current calendar day in the app's zone."""
    return now().date()


def start_of_day(day: date) -> datetime:
    """Midnight starting `day` in the app's zone, aware. Built with the zone, not by subtracting
    hours, so a DST change that day still lands on the real midnight."""
    return datetime.combine(day, time.min, tzinfo=app_timezone())


def start_of_week(day: date) -> datetime:
    """Midnight starting the Monday (ISO 8601) of `day`'s week, in the app's zone."""
    return start_of_day(day - timedelta(days=day.weekday()))
