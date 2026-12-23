import uuid
from datetime import UTC, date, datetime, timedelta

from conftest import mint_invite_code
from sqlalchemy import create_engine, func, select

from config import get_settings
from persistence.base import get_session_factory
from persistence.notifications import (
    NotificationDeliveryModel,
    NotificationModel,
    NotificationPreferencesModel,
    PushSubscriptionModel,
)
from services.notifications import NotificationService
from services.notifications.content import BirthdayEntry
from services.notifications.runner import (
    _LOCK_KEY_TEXT,
    _locked_tick,
    _mark_delivered,
    _seconds_until_midnight,
    _streaks_at_risk,
    run_tick,
)


def _register_user(auth_service):
    unique = uuid.uuid4().hex[:8]
    return auth_service.register(
        email=f"runner-{unique}@example.com",
        username=f"runner-{unique}",
        full_name="Runner Test User",
        password="correct-horse-battery-staple",
        invite_code=mint_invite_code(),
    )


class TestSecondsUntilMidnight:
    def test_at_exactly_midnight_a_full_day_remains(self):
        assert _seconds_until_midnight(datetime(2026, 1, 5, 0, 0, 0)) == 24 * 60 * 60

    def test_one_second_before_midnight(self):
        assert _seconds_until_midnight(datetime(2026, 1, 5, 23, 59, 59)) == 1

    def test_at_9pm_three_hours_remain(self):
        assert _seconds_until_midnight(datetime(2026, 1, 5, 21, 0, 0)) == 3 * 60 * 60

    def test_never_negative(self):
        assert _seconds_until_midnight(datetime(2026, 1, 5, 23, 59, 59, 999999)) >= 0


class TestMarkDelivered:
    def test_the_first_delivery_of_the_day_returns_true(self, db_session, auth_service):
        user = _register_user(auth_service)
        assert _mark_delivered(db_session, user.id, "birthdays", date(2026, 1, 5)) is True

    def test_a_second_delivery_of_the_same_kind_and_day_returns_false(self, db_session, auth_service):
        user = _register_user(auth_service)
        today = date(2026, 1, 5)
        _mark_delivered(db_session, user.id, "birthdays", today)
        assert _mark_delivered(db_session, user.id, "birthdays", today) is False

    def test_a_different_kind_the_same_day_is_independent(self, db_session, auth_service):
        user = _register_user(auth_service)
        today = date(2026, 1, 5)
        _mark_delivered(db_session, user.id, "birthdays", today)
        assert _mark_delivered(db_session, user.id, "album_anniversary", today) is True

    def test_the_same_kind_a_different_day_is_independent(self, db_session, auth_service):
        user = _register_user(auth_service)
        _mark_delivered(db_session, user.id, "birthdays", date(2026, 1, 5))
        assert _mark_delivered(db_session, user.id, "birthdays", date(2026, 1, 6)) is True

    def test_a_test_run_always_sends_and_records_nothing(self, db_session, auth_service):
        user = _register_user(auth_service)
        today = date(2026, 1, 5)
        _mark_delivered(db_session, user.id, "birthdays", today)

        assert _mark_delivered(db_session, user.id, "birthdays", today, test_run=True) is True
        assert _mark_delivered(db_session, user.id, "album_anniversary", today, test_run=True) is True
        recorded = db_session.scalar(
            select(func.count())
            .select_from(NotificationDeliveryModel)
            .where(NotificationDeliveryModel.user_id == user.id)
        )
        assert recorded == 1


class TestTestRunTick:
    def test_a_simulated_future_tick_does_not_prune_real_deliveries(self, db_session, auth_service, immich_service):
        user = _register_user(auth_service)
        delivered_on = date(2026, 1, 5)
        _mark_delivered(db_session, user.id, "birthdays", delivered_on)

        # 14:00 is album_anniversary's slot, so the tick does run (and would prune) - far enough
        # in the future that this row is past the retention window.
        simulated = datetime.combine(delivered_on + timedelta(days=365), datetime.min.time()).replace(hour=14)
        run_tick(db_session, get_settings(), immich_service, simulated, only_user_id=user.id)

        still_there = db_session.scalar(
            select(NotificationDeliveryModel.id).where(NotificationDeliveryModel.user_id == user.id)
        )
        assert still_there is not None


class TestHistory:
    NOON = datetime(2026, 1, 5, 12, 0)

    def _subscribed_user(self, db_session, auth_service):
        user = _register_user(auth_service)
        db_session.add(NotificationPreferencesModel(user_id=user.id, birthdays=True))
        db_session.add(PushSubscriptionModel(user_id=user.id, endpoint=f"https://push/{user.id}", p256dh="k", auth="a"))
        db_session.commit()
        return user

    def _tick(self, monkeypatch, db_session, immich_service, only_user_id=None):
        """Runs the birthdays slot with one known birthday, returning the URL each user's push got."""
        entry = BirthdayEntry(person_id=uuid.uuid4(), name="Ana", age=30)
        urls = {}
        monkeypatch.setattr(NotificationService, "push_enabled", True)
        monkeypatch.setattr("services.notifications.runner.content.todays_birthdays", lambda *_: [entry])
        monkeypatch.setattr(
            NotificationService, "send_to_user", lambda _self, user_id, *, url, **_: urls.update({user_id: url})
        )
        run_tick(db_session, get_settings(), immich_service, self.NOON, only_user_id)
        return entry, urls

    def _history(self, db_session, user):
        return list(db_session.scalars(select(NotificationModel).where(NotificationModel.user_id == user.id)))

    def test_a_sent_notification_is_kept_once_and_the_push_opens_it(
        self, monkeypatch, db_session, auth_service, immich_service
    ):
        user = self._subscribed_user(db_session, auth_service)

        entry, urls = self._tick(monkeypatch, db_session, immich_service)
        _, repeated = self._tick(monkeypatch, db_session, immich_service)

        [row] = self._history(db_session, user)
        assert row.kind == "birthdays"
        assert row.details == {"people": [{"person_id": str(entry.person_id), "name": "Ana", "age": 30}]}
        assert urls[user.id] == f"/notifications#{row.id}"
        assert user.id not in repeated

    def test_without_the_push_turned_on_it_is_still_kept(self, monkeypatch, db_session, auth_service, immich_service):
        user = _register_user(auth_service)

        _, urls = self._tick(monkeypatch, db_session, immich_service)

        assert [row.kind for row in self._history(db_session, user)] == ["birthdays"]
        assert user.id not in urls

    def test_a_deleted_account_gets_nothing(self, monkeypatch, db_session, auth_service, immich_service):
        user = _register_user(auth_service)
        user.deleted_at = datetime.now(UTC)
        db_session.commit()

        self._tick(monkeypatch, db_session, immich_service)

        assert self._history(db_session, user) == []

    def test_a_test_run_is_not_kept(self, monkeypatch, db_session, auth_service, immich_service):
        user = self._subscribed_user(db_session, auth_service)

        _, urls = self._tick(monkeypatch, db_session, immich_service, only_user_id=user.id)

        assert urls == {user.id: "/notifications"}
        assert self._history(db_session, user) == []

    def test_old_ones_are_pruned(self, monkeypatch, db_session, auth_service, immich_service):
        user = _register_user(auth_service)
        for day in (datetime(2025, 11, 1, tzinfo=UTC), datetime(2025, 12, 1, tzinfo=UTC)):
            db_session.add(NotificationModel(user_id=user.id, kind="daily_available", details={}, created_at=day))
        db_session.commit()

        self._tick(monkeypatch, db_session, immich_service)

        assert [row.created_at.month for row in self._history(db_session, user) if row.kind == "daily_available"] == [
            12
        ]

    def test_streaks_at_risk_lists_every_one_longest_first(self):
        streaks = {("a", "x"): 2, ("b", "x"): 0, ("c", "x"): 7, ("d", "x"): 9}
        unfinished = [("a", "x"), ("b", "x"), ("c", "x")]
        assert [(s["game_type"], s["streak"]) for s in _streaks_at_risk(unfinished, streaks)] == [("c", 7), ("a", 2)]


class TestLockedTick:
    def test_the_advisory_lock_is_released_after_a_tick_that_commits(self, app_engine, immich_service):
        # Several idle connections in the pool: the work session's commits (the prune at least)
        # hand its connection back and pick up a different one, which is exactly what used to make
        # the unlock run on the wrong connection and leave the lock stuck.
        engine = create_engine(app_engine.url, pool_size=4)
        try:
            warm = [engine.connect() for _ in range(4)]
            for conn in warm:
                conn.close()

            # 14:00 is album_anniversary's slot, so the tick runs and prunes (= commits).
            for _ in range(2):
                _locked_tick(
                    get_session_factory(engine),
                    get_settings(),
                    immich_service,
                    datetime(2026, 1, 5, 14, 0),
                    None,
                )

            lock_key = func.hashtextextended(_LOCK_KEY_TEXT, 0)
            with app_engine.connect() as other:
                assert other.execute(select(func.pg_try_advisory_lock(lock_key))).scalar() is True
                other.execute(select(func.pg_advisory_unlock(lock_key)))
        finally:
            engine.dispose()
