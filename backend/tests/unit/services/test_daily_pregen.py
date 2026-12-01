"""services/daily/pregen.py's DailyPregenRunner - run_once against the real test database and dev
Immich, with the enabled-modes listing pinned to one cheap mode (Persondle) so the test neither
depends on nor builds whatever other modes earlier tests happened to enable."""

from datetime import date

import pytest
from sqlalchemy import func, select

from games.errors import NotEnoughContentError
from games.immichdle import GAME_TYPE as IMMICHDLE_TYPE
from games.immichdle import MODE_PERSON
from persistence.base import get_session_factory
from persistence.daily import DailyChallengeModel
from services.daily import pregen as daily_pregen
from services.daily.pregen import DailyPregenRunner

# Far in the future and unique to this file, so no other test's challenge rows can collide.
_DAY = date(2999, 1, 1)


class _OnlyPersondle:
    def __init__(self, session) -> None:
        pass

    def list_enabled(self):
        return [(IMMICHDLE_TYPE, MODE_PERSON)]


@pytest.fixture
def runner(monkeypatch, immich_service):
    monkeypatch.setattr(daily_pregen, "DailySettingsService", _OnlyPersondle)
    return DailyPregenRunner(get_session_factory(), immich_service)


def _challenges_for(db_session, day: date) -> int:
    return db_session.scalar(
        select(func.count())
        .select_from(DailyChallengeModel)
        .where(
            DailyChallengeModel.challenge_date == day,
            DailyChallengeModel.game_type == IMMICHDLE_TYPE,
            DailyChallengeModel.mode == MODE_PERSON,
        )
    )


class TestRunOnce:
    def test_generates_a_missing_challenge_once(self, runner, db_session):
        assert runner.run_once(_DAY) == [(IMMICHDLE_TYPE, MODE_PERSON)]
        assert runner.run_once(_DAY) == [(IMMICHDLE_TYPE, MODE_PERSON)]  # already there, no duplicate

        assert _challenges_for(db_session, _DAY) == 1

    def test_a_mode_without_enough_content_is_not_retried_the_same_day(self, runner, monkeypatch):
        attempts = []

        def failing(self, challenge_date, game_type, mode):
            attempts.append(challenge_date)
            raise NotEnoughContentError("nothing to build from")

        monkeypatch.setattr(daily_pregen.DailyChallengeService, "get_or_create_challenge", failing)

        assert runner.run_once(date(2999, 2, 1)) == []
        assert runner.run_once(date(2999, 2, 1)) == []
        assert len(attempts) == 1

        # A new day gets a fresh attempt.
        runner.run_once(date(2999, 2, 2))
        assert len(attempts) == 2


class TestStart:
    def test_disabled_runner_never_starts_a_thread(self, immich_service):
        runner = DailyPregenRunner(get_session_factory(), immich_service, enabled=False)
        runner.start()
        assert runner._thread is None
