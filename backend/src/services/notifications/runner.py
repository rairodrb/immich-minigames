"""The scheduler thread: ticks every 60s, decides (via schedule.py, on already-fetched data) what
to send this minute, and sends it (via NotificationService.send_to_user). Mirrors
services/embedding_jobs.py's thread/event shape, with one real difference from that precedent:
this one starts unconditionally at boot (main.py's lifespan) whenever push is configured at all,
rather than waiting for something to trigger it - a schedule not tied to any request.

Multi-process safety: pg_try_advisory_lock (non-blocking - a tick that can't get the lock just
skips this minute rather than queuing behind another process) with its own text-key namespace
("notif-tick", distinct from services/daily/challenge_service.py's "daily:..." keys, so hashtextextended
can never collide the two locks). Unlike services/daily/challenge_service.py's pg_advisory_xact_lock (
transaction-scoped, auto-released on commit), pg_try_advisory_lock is scoped to the Postgres
session, i.e. to one physical connection - so it's taken and released on a dedicated connection
held open for the whole tick (_locked_tick), never through the work Session: that one hands its
connection back to the pool on every commit(), so an unlock issued through it would usually run on
a different connection, fail, and leave the lock stuck on a pooled connection.

Restart safety: notification_deliveries' unique (user_id, kind, day) index, INSERT ... ON CONFLICT
DO NOTHING before sending - a tick that re-processes a day already delivered (a restart mid-grace-
window) finds every user already marked and sends nothing twice.

At-most-once, by decision: the delivery row is committed *before* the send, so a send that fails
(push service down, process killed mid-send) is never retried that day. The alternative - retrying
until a send succeeds - risks the opposite failure, a duplicate notification whenever the send
went through but the bookkeeping after it didn't. For four low-stakes daily reminders, a missed one
is the better failure than a repeated one.
"""

import logging
import threading
from datetime import date, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, sessionmaker

import clock
from config import Settings
from persistence.games_repository import GameRepository
from persistence.notifications import (
    NotificationDeliveryModel,
    NotificationModel,
    NotificationPreferencesModel,
    PushSubscriptionModel,
)
from services.daily.settings import DailySettingsService
from services.daily.status import get_daily_status
from services.immich import ImmichService
from services.notifications import NotificationService, content, messages, schedule
from services.reports_service import ReportsService

logger = logging.getLogger(__name__)

TICK_INTERVAL_SECONDS = 60
# Distinct namespace from services/daily/challenge_service.py's "daily:{challenge_date}:{game_type}:{mode}"
# keys - any string works as long as it can never collide with that prefix.
_LOCK_KEY_TEXT = "notif-tick"
# notification_deliveries exists purely for idempotency, not history - nothing ever reads a row
# older than "today", so this just keeps the table from growing forever.
_DELIVERY_RETENTION_DAYS = 30
# How far back the Notifications page goes. Short enough (a few a day at most) that it can list
# everything without paging.
_HISTORY_RETENTION_DAYS = 60
# Where tapping a notification lands, with its id as the fragment.
_HISTORY_URL = "/notifications"


def _seconds_until_midnight(now: datetime) -> int:
    """None of the four notifications say anything true past the server's own midnight ("today"
    changes meaning), so the push service should give up and drop it there instead of delivering
    something misleading to a device that reconnects tomorrow."""
    tomorrow = datetime.combine(now.date() + timedelta(days=1), datetime.min.time())
    return max(0, int((tomorrow - now).total_seconds()))


def _candidate_user_ids(session: Session, preference_flag, only_user_id: UUID | None) -> list[UUID]:
    """Users with the given notification_preferences flag on AND at least one subscribed device -
    a preference with zero devices, or a device whose owner never touched preferences (still
    False by default), has nothing to receive anyway. `only_user_id` narrows it to that one user
    (a test tick, see run_tick)."""
    stmt = (
        select(NotificationPreferencesModel.user_id)
        .join(PushSubscriptionModel, PushSubscriptionModel.user_id == NotificationPreferencesModel.user_id)
        .where(preference_flag.is_(True))
        .distinct()
    )
    if only_user_id is not None:
        stmt = stmt.where(NotificationPreferencesModel.user_id == only_user_id)
    return list(session.scalars(stmt))


def _mark_delivered(session: Session, user_id: UUID, kind: str, today: date, *, test_run: bool = False) -> bool:
    """True if this is the first delivery of (user_id, kind, today) - False means some earlier
    tick (this process or another) already sent it, so the caller must not send again.

    Checks via RETURNING, not rowcount - an INSERT ... ON CONFLICT DO NOTHING reports rowcount as
    -1 (this driver's "not available" sentinel) whether or not the conflict actually happened,
    which would make this always look like the caller should skip sending. RETURNING has no such
    ambiguity: a skipped insert returns zero rows, a real one returns the row it inserted.

    A test run always sends and records nothing - recording it would "consume" the real
    notification of that (possibly simulated) day.

    Doesn't commit: _record_delivery does, together with the history row."""
    if test_run:
        return True
    stmt = (
        pg_insert(NotificationDeliveryModel)
        .values(id=uuid4(), user_id=user_id, kind=kind, day=today)
        .on_conflict_do_nothing(index_elements=["user_id", "kind", "day"])
        .returning(NotificationDeliveryModel.id)
    )
    return session.execute(stmt).scalar() is not None


def _record_delivery(
    session: Session, user_id: UUID, kind: str, today: date, details: dict, *, test_run: bool
) -> str | None:
    """Marks the notification as delivered and adds it to the account's history, in one
    transaction. Returns the URL the push should open, or None if it was already sent today."""
    if not _mark_delivered(session, user_id, kind, today, test_run=test_run):
        return None
    if test_run:
        return _HISTORY_URL
    notification = NotificationModel(id=uuid4(), user_id=user_id, kind=kind, details=details)
    url = f"{_HISTORY_URL}#{notification.id}"
    session.add(notification)
    session.commit()
    return url


def _streaks_at_risk(unfinished_modes: list[tuple[str, str]], streaks: dict[tuple[str, str], int]) -> list[dict]:
    """Every streak today's end would break, longest first - the push only has room for one."""
    at_risk = [
        {"game_type": game_type, "mode": mode, "streak": streaks[game_type, mode]}
        for game_type, mode in unfinished_modes
        if streaks[game_type, mode] > 0
    ]
    return sorted(at_risk, key=lambda s: s["streak"], reverse=True)


def _process_daily(
    session: Session,
    notification_service: NotificationService,
    daily_settings_service: DailySettingsService,
    game_repository: GameRepository,
    now: datetime,
    active_kinds: list[str],
    only_user_id: UUID | None,
) -> None:
    want_available = "daily_available" in active_kinds
    want_reminder = "daily_reminder" in active_kinds
    if not want_available and not want_reminder:
        return

    today = now.date()
    user_ids = _candidate_user_ids(session, NotificationPreferencesModel.daily_reminders, only_user_id)
    if not user_ids:
        return

    # One query for every user and every mode's streak (through yesterday - see
    # schedule.decide_daily_notification's docstring for why yesterday, never today) instead of
    # one per user.
    streaks = game_repository.daily_streaks_by_mode(user_ids, today - timedelta(days=1))
    ttl = _seconds_until_midnight(now)

    for user_id in user_ids:
        try:
            statuses = get_daily_status(game_repository, daily_settings_service, user_id, today)
            enabled_modes = [(s.game_type, s.mode) for s in statuses]
            unfinished_modes = [(s.game_type, s.mode) for s in statuses if s.status != "finished"]
            user_streaks = {(gt, m): streaks.get((user_id, gt, m), 0) for gt, m in enabled_modes}

            decision = schedule.decide_daily_notification(enabled_modes, unfinished_modes, user_streaks)
            if decision is None:
                continue
            if decision.kind == "daily_available" and not want_available:
                continue
            if decision.kind == "daily_reminder" and not want_reminder:
                continue

            details = (
                {"streaks": _streaks_at_risk(unfinished_modes, user_streaks)}
                if decision.kind == "daily_reminder"
                else {}
            )
            url = _record_delivery(session, user_id, decision.kind, today, details, test_run=only_user_id is not None)
            if url is None:
                continue

            preferences = notification_service.get_preferences(user_id)
            if decision.kind == "daily_available":
                message = messages.daily_available(preferences.language)
            elif decision.variant == "streak_at_risk":
                message = messages.daily_reminder_streak_at_risk(
                    preferences.language, decision.game_type, decision.streak
                )
            else:
                message = messages.daily_reminder_generic(preferences.language)

            notification_service.send_to_user(
                user_id, title=message.title, body=message.body, url=url, tag=decision.kind, ttl=ttl
            )
        except Exception:
            # Without the rollback a DB error would leave the session unusable and fail every
            # remaining user of this tick too.
            session.rollback()
            logger.exception("daily notification failed for user %s", user_id)


def _process_installation_wide(
    session: Session,
    notification_service: NotificationService,
    now: datetime,
    kind: str,
    preference_flag,
    build_message,
    details: dict,
    only_user_id: UUID | None,
) -> None:
    """Shared shape for birthdays and album_anniversary - both compute one piece of content ONCE
    (not per user, unlike the daily reminder) and fan the same message out to every candidate
    user, in their own language."""
    today = now.date()
    user_ids = _candidate_user_ids(session, preference_flag, only_user_id)
    if not user_ids:
        return
    ttl = _seconds_until_midnight(now)
    for user_id in user_ids:
        try:
            url = _record_delivery(session, user_id, kind, today, details, test_run=only_user_id is not None)
            if url is None:
                continue
            preferences = notification_service.get_preferences(user_id)
            message = build_message(preferences.language)
            notification_service.send_to_user(
                user_id, title=message.title, body=message.body, url=url, tag=kind, ttl=ttl
            )
        except Exception:
            session.rollback()
            logger.exception("%s notification failed for user %s", kind, user_id)


def _prune_old_rows(session: Session, today: date) -> None:
    cutoff = today - timedelta(days=_DELIVERY_RETENTION_DAYS)
    session.execute(delete(NotificationDeliveryModel).where(NotificationDeliveryModel.day < cutoff))
    history_start = clock.start_of_day(today - timedelta(days=_HISTORY_RETENTION_DAYS))
    session.execute(delete(NotificationModel).where(NotificationModel.created_at < history_start))
    session.commit()


def run_tick(
    session: Session,
    settings: Settings,
    immich_service: ImmichService,
    now: datetime,
    only_user_id: UUID | None = None,
) -> None:
    """One tick's worth of work, already inside the advisory lock - never called directly except
    by _locked_tick (below) and tests, which don't need the lock dance.

    `only_user_id` makes it a test run (the admin force-tick endpoint): sends only to that user's
    devices, records no deliveries and prunes nothing - a simulated `now` must neither consume
    anyone's real notification of that day nor, if it's in the future, delete real delivery rows
    as "old"."""
    active_kinds = schedule.active_kinds_for_tick(now)
    if not active_kinds:
        return
    today = now.date()

    notification_service = NotificationService(session, settings)
    reports_service = ReportsService(session)
    game_repository = GameRepository(session)
    daily_settings_service = DailySettingsService(session)

    if "daily_available" in active_kinds or "daily_reminder" in active_kinds:
        _process_daily(
            session, notification_service, daily_settings_service, game_repository, now, active_kinds, only_user_id
        )

    if "birthdays" in active_kinds:
        entries = content.todays_birthdays(immich_service, reports_service, today)
        if entries:
            _process_installation_wide(
                session,
                notification_service,
                now,
                "birthdays",
                NotificationPreferencesModel.birthdays,
                lambda language: messages.birthdays(language, entries),
                {"people": [{"person_id": str(e.person_id), "name": e.name, "age": e.age} for e in entries]},
                only_user_id,
            )

    if "album_anniversary" in active_kinds:
        album_entries = content.todays_album_anniversaries(immich_service, today)
        if album_entries:
            _process_installation_wide(
                session,
                notification_service,
                now,
                "album_anniversary",
                NotificationPreferencesModel.album_anniversary,
                lambda language: messages.album_anniversary(language, album_entries),
                {
                    "albums": [
                        {"album_id": str(e.album_id), "name": e.name, "years_ago": e.years_ago} for e in album_entries
                    ]
                },
                only_user_id,
            )

    if only_user_id is None:
        _prune_old_rows(session, today)


def _locked_tick(
    session_factory: sessionmaker,
    settings: Settings,
    immich_service: ImmichService,
    now: datetime,
    only_user_id: UUID | None,
) -> None:
    session = session_factory()
    try:
        lock_key = func.hashtextextended(_LOCK_KEY_TEXT, 0)
        # A dedicated connection, held for the whole tick, separate from the work session - see the
        # module docstring for why the lock can't go through `session`.
        with session.get_bind().connect() as lock_conn:
            acquired = lock_conn.execute(select(func.pg_try_advisory_lock(lock_key))).scalar()
            # Ends the implicit transaction right away rather than leaving lock_conn "idle in
            # transaction" for the whole tick - the advisory lock itself outlives the commit.
            lock_conn.commit()
            if not acquired:
                return
            try:
                run_tick(session, settings, immich_service, now, only_user_id)
            finally:
                lock_conn.execute(select(func.pg_advisory_unlock(lock_key)))
                lock_conn.commit()
    finally:
        session.close()


class NotificationRunner:
    def __init__(
        self,
        session_factory: sessionmaker,
        settings: Settings,
        immich_service: ImmichService,
    ) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._immich_service = immich_service
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()

    def start(self) -> None:
        """No-op if already running, and if push isn't configured at all - starting a thread that
        would just fail every send is worse than not starting one (see PushNotConfiguredError)."""
        if self._thread is not None or not self._settings.push_enabled:
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="notification-scheduler")
        self._thread.start()
        # Every log line's own timestamp prefix is UTC (observability/logging_setup.py's formatters always
        # convert to UTC for display) - this scheduler compares against the app's own local time
        # instead (APP_TIMEZONE, see src/clock.py; e.g. America/Santiago is UTC-3/-4). Stated
        # explicitly here because that gap is easy to hit while hand-testing a slot time off a log
        # timestamp: reading "00:20" from a log line and setting a slot to "00:20" silently means
        # something hours away from what was intended.
        logger.info("notification scheduler started - comparing against local time %s, not UTC", clock.now())

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_tick_now()
            except Exception:
                logger.exception("notification tick crashed")
            # Event.wait, not time.sleep - wakes immediately on shutdown() instead of finishing
            # out up to 60s of a sleep nobody needs anymore.
            self._stop_event.wait(TICK_INTERVAL_SECONDS)

    def run_tick_now(self, now: datetime | None = None, only_user_id: UUID | None = None) -> None:
        """The real tick, and also what api/admin_notifications_api.py's force-tick test endpoint
        calls directly with an explicit `now` - simulating any time of day without touching the
        system clock - and `only_user_id` (a test run, see run_tick)."""
        # The app's local wall-clock time (src/clock.py - one zone per installation), made naive:
        # schedule.py's SLOT_TIMES/comparisons are naive local times throughout.
        _locked_tick(
            self._session_factory,
            self._settings,
            self._immich_service,
            now or clock.now().replace(tzinfo=None),
            only_user_id,
        )

    def shutdown(self, timeout: float = 5.0) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=timeout)
