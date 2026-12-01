import uuid
from datetime import date, datetime, timedelta

from conftest import mint_invite_code
from sqlalchemy import create_engine, func, select

from config import get_settings
from persistence.base import get_session_factory
from persistence.notifications import NotificationDeliveryModel
from services.notifications.runner import (
    _LOCK_KEY_TEXT,
    _locked_tick,
    _mark_delivered,
    _seconds_until_midnight,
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
    def test_a_simulated_future_tick_does_not_prune_real_deliveries(
        self, db_session, auth_service, immich_service, ml_service
    ):
        user = _register_user(auth_service)
        delivered_on = date(2026, 1, 5)
        _mark_delivered(db_session, user.id, "birthdays", delivered_on)

        # 14:00 is album_anniversary's slot, so the tick does run (and would prune) - far enough
        # in the future that this row is past the retention window.
        simulated = datetime.combine(delivered_on + timedelta(days=365), datetime.min.time()).replace(hour=14)
        run_tick(db_session, get_settings(), immich_service, ml_service, simulated, only_user_id=user.id)

        still_there = db_session.scalar(
            select(NotificationDeliveryModel.id).where(NotificationDeliveryModel.user_id == user.id)
        )
        assert still_there is not None


class TestLockedTick:
    def test_the_advisory_lock_is_released_after_a_tick_that_commits(self, app_engine, immich_service, ml_service):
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
                    ml_service,
                    datetime(2026, 1, 5, 14, 0),
                    None,
                )

            lock_key = func.hashtextextended(_LOCK_KEY_TEXT, 0)
            with app_engine.connect() as other:
                assert other.execute(select(func.pg_try_advisory_lock(lock_key))).scalar() is True
                other.execute(select(func.pg_advisory_unlock(lock_key)))
        finally:
            engine.dispose()
