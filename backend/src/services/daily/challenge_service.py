"""
Generates the shared, pre-computed content every player of a (challenge_date, game_type, mode)
plays that day (see persistence/daily.py's DailyChallengeModel). Content generation itself is
entirely delegated to each game's own `games/<game>/daily.py::build_spec()` (games/daily.py's
DailySupport contract) - this module owns only what's genuinely generic across every game: the
challenge date, the advisory lock, the race-safe insert, the cross-day exclusion window, and the
hard exclusion (services/excluding_content_queries.py) that applies it.

Named DailyChallengeService (not "daily games") because services/daily/games_service.py's
DailyGamesService is a different thing - this one generates the shared challenge content, that one
turns a generated challenge into a specific player's played game.
"""

from datetime import date, timedelta
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from games.registry import GAMES
from persistence.daily import DailyChallengeModel
from services.daily.settings import DailySettingsService
from services.errors import NotEnoughContentError, UnsupportedGameError
from services.excluding_content_queries import Exclusions, with_exclusions
from services.immich import ImmichService
from services.reports_service import ReportsService


class DailyChallengeService:
    def __init__(
        self, session: Session, immich_service: ImmichService, reports_service: ReportsService | None = None
    ) -> None:
        self._session = session
        self._immich_service = immich_service
        self._daily_settings_service = DailySettingsService(session)
        # Defaults to self-constructing when omitted, same convention as GameFactory's own
        # reports_service - existing callers that predate reports-exclusion keep working.
        self._reports_service = reports_service or ReportsService(session)

    def get_or_create_challenge(self, challenge_date: date, game_type: str, mode: str) -> DailyChallengeModel:
        existing = self._get_challenge(challenge_date, game_type, mode)
        if existing is not None:
            return existing

        # Serializes concurrent first-players of the same (day, game_type, mode): generation is the
        # expensive part (MoreOrLess pays one sampling query per chain link), so instead of two
        # racing requests both generating and one being discarded, the loser blocks here until the
        # winner's commit releases the lock (it's transaction-scoped - the commit below, or the
        # request teardown's rollback on failure, always frees it), then finds the winner's row on
        # the re-SELECT right after. The ON CONFLICT insert below stays as the correctness
        # backstop; this lock is purely about not duplicating the generation work.
        self._session.execute(
            select(func.pg_advisory_xact_lock(func.hashtextextended(f"daily:{challenge_date}:{game_type}:{mode}", 0)))
        )
        existing = self._get_challenge(challenge_date, game_type, mode)
        if existing is not None:
            return existing

        settings = self._daily_settings_service.get_settings(game_type, mode)
        no_repeat_days = int(settings.get("no_repeat_days", 0))
        exclude_ids = self._collect_recent_exclusion_ids(game_type, mode, challenge_date, no_repeat_days)

        try:
            spec = self._build_spec(game_type, mode, settings, exclude_ids)
        except NotEnoughContentError:
            if not exclude_ids:
                raise
            # Fallback: the exclusion window, not the library itself, may be what's too tight -
            # retry once with no historical exclusion at all.
            spec = self._build_spec(game_type, mode, settings, frozenset())

        # INSERT ... ON CONFLICT DO NOTHING + re-SELECT - if two requests race to generate the
        # same day's first challenge, whichever INSERT lands first wins and the loser just reads
        # that row back, no locking needed.
        stmt = (
            pg_insert(DailyChallengeModel)
            .values(
                id=uuid4(), challenge_date=challenge_date, game_type=game_type, mode=mode, spec=spec, settings=settings
            )
            .on_conflict_do_nothing(constraint="uq_daily_challenges_date_type_mode")
        )
        self._session.execute(stmt)
        # Committed here rather than with the caller's work: the challenge is shared by every player
        # of the day, so it must survive whatever happens to the attempt that triggered it (e.g.
        # create_daily_game losing its own unique-index race and rolling back).
        self._session.commit()

        winner = self._get_challenge(challenge_date, game_type, mode)
        if winner is None:  # either our INSERT or the racing one must have landed
            raise RuntimeError(f"daily challenge for {challenge_date}/{game_type}/{mode} vanished after insert")
        return winner

    def _get_challenge(self, challenge_date: date, game_type: str, mode: str) -> DailyChallengeModel | None:
        return self._session.execute(
            select(DailyChallengeModel).where(
                DailyChallengeModel.challenge_date == challenge_date,
                DailyChallengeModel.game_type == game_type,
                DailyChallengeModel.mode == mode,
            )
        ).scalar_one_or_none()

    def _collect_recent_exclusion_ids(
        self, game_type: str, mode: str, before_date: date, no_repeat_days: int
    ) -> frozenset[UUID]:
        if no_repeat_days <= 0:
            return frozenset()
        spec_entry = GAMES.get((game_type, mode))
        if spec_entry is None or spec_entry.daily is None:
            return frozenset()
        cutoff = before_date - timedelta(days=no_repeat_days)
        specs = (
            self._session.execute(
                select(DailyChallengeModel.spec).where(
                    DailyChallengeModel.game_type == game_type,
                    DailyChallengeModel.mode == mode,
                    DailyChallengeModel.challenge_date >= cutoff,
                    DailyChallengeModel.challenge_date < before_date,
                )
            )
            .scalars()
            .all()
        )
        ids: set[UUID] = set()
        for spec in specs:
            # MoreOrLess's exclusion_ids() always returns set(), so this naturally stays empty for
            # it without any game-type special case here.
            ids |= spec_entry.daily.exclusion_ids(spec)
        return frozenset(ids)

    def _build_spec(
        self, game_type: str, mode: str, settings: dict[str, float], exclude_ids: frozenset[UUID]
    ) -> dict[str, Any]:
        spec_entry = GAMES.get((game_type, mode))
        if spec_entry is None or spec_entry.daily is None:
            raise UnsupportedGameError(f"unsupported daily game/mode: {game_type}/{mode}")
        # The no-repeat window is a hard exclusion, reports a soft one: when open reports empty a
        # sample, the retry drops only them and keeps the window.
        windowed = with_exclusions(self._immich_service, hard=Exclusions.everywhere(exclude_ids))
        content_source = self._reports_service.filter_for(windowed, game_type, mode)
        return spec_entry.daily.build_spec(mode, content_source, settings)
