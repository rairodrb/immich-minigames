"""Persistence layer for this app's own games/rounds tables (persistence/games.py) - the only
module directly issuing SQLAlchemy queries/mutations against GameModel/RoundModel. Every service
that needs to read or write a game row (services/games_service.py, services/daily/games_service.py,
services/scores_service.py) depends on this instead of touching the session itself, so none of them
has to duplicate a SELECT/UPDATE shape the others already need.
"""

from collections.abc import Iterable, Sequence
from datetime import date, timedelta
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import Row, func, or_, select, tuple_
from sqlalchemy.orm import Session

import clock
from games.base import BaseGame, BaseRound
from persistence.daily import DailyChallengeModel
from persistence.games import GameModel, RoundModel
from persistence.users import UserModel, public_username


class GameRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get(self, game_id: UUID) -> GameModel | None:
        """Plain read, for showing a game - no lock: a game loaded this way is never played
        (playing always goes through get_for_update)."""
        return self._session.get(GameModel, game_id)

    def get_for_update(self, game_id: UUID) -> GameModel | None:
        # SELECT ... FOR UPDATE - the load right before playing a round, so locking it here closes
        # the race where two simultaneous plays of the same round both pass play_loaded_round's
        # current_round.id check and both score. Everything happens in one transaction per request
        # (api/deps.py's get_db_session), so the lock is held for at most one request.
        return self._session.get(GameModel, game_id, with_for_update=True)

    def get_active(self, game_type: str, mode: str, user_id: UUID) -> GameModel | None:
        # ORDER BY created_at DESC LIMIT 1 rather than scalar_one() deliberately tolerates more
        # than one matching row (a stray unfinished game left over from before the `abandoned`
        # column existed, or the documented cross-tab race in abandon_active) by just picking the
        # most recent, instead of crashing.
        return self._session.execute(
            select(GameModel)
            .where(
                GameModel.game_type == game_type,
                GameModel.mode == mode,
                GameModel.finished.is_(False),
                GameModel.abandoned.is_(False),
                # A daily game lives in its own world, resumed only through its own status
                # endpoint - the normal idle screen's "Continuar" must never surface one.
                GameModel.daily_challenge_id.is_(None),
                GameModel.user_id == user_id,
            )
            .order_by(GameModel.created_at.desc())
            .limit(1)
        ).scalar_one_or_none()

    def get_recent(self, user_id: UUID, limit: int) -> Sequence[GameModel]:
        return (
            self._session.execute(
                select(GameModel)
                .where(
                    GameModel.user_id == user_id,
                    or_(GameModel.finished.is_(True), GameModel.abandoned.is_(True)),
                )
                .order_by(GameModel.created_at.desc())
                .limit(limit)
            )
            .scalars()
            .all()
        )

    def personal_records(self, user_id: UUID) -> Sequence[Row]:
        return self._session.execute(
            select(GameModel.game_type, GameModel.mode, func.max(GameModel.score))
            .where(
                GameModel.finished.is_(True),
                # Daily scores aren't comparable to normal play (different settings, separate
                # leaderboard).
                GameModel.daily_challenge_id.is_(None),
                GameModel.user_id == user_id,
            )
            .group_by(GameModel.game_type, GameModel.mode)
        ).all()

    def leaderboard_rows(self, game_type: str, mode: str, window: Literal["all", "weekly", "daily"]) -> Sequence[Row]:
        best_score = func.max(GameModel.score).label("best_score")
        stmt = (
            select(public_username, UserModel.skin_person_id, best_score)
            .select_from(GameModel)
            .join(UserModel, UserModel.id == GameModel.user_id)
            .where(
                GameModel.game_type == game_type,
                GameModel.mode == mode,
                GameModel.finished.is_(True),
                # The normal leaderboard never mixes in daily scores - the daily leaderboard is its
                # own query scoped to one challenge (see daily_leaderboard_rows below).
                GameModel.daily_challenge_id.is_(None),
            )
            .group_by(UserModel.id, UserModel.username, UserModel.skin_person_id)
            # Ties broken by username so rank and the top-15 cut are stable between requests.
            .order_by(best_score.desc(), func.lower(UserModel.username))
            .limit(15)
        )
        if window != "all":
            # Filters by when the game *started* (created_at), not when it finished - a game begun
            # before the window opened doesn't count in it even if it ended inside. Deliberate:
            # games are short, and it keeps the window a property of the game from its first round.
            # The boundary is computed in the app's zone (src/clock.py), not with Postgres's
            # date_trunc(now()) - that uses the DB session's zone, so the daily leaderboard would
            # reset at a different hour than the daily challenge. Weekly is Monday-based (ISO
            # 8601), matching "semanal desde el lunes".
            today = clock.today()
            start = clock.start_of_day(today) if window == "daily" else clock.start_of_week(today)
            stmt = stmt.where(GameModel.created_at >= start)
        return self._session.execute(stmt).all()

    def daily_challenge_id(self, game_type: str, mode: str, challenge_date: date) -> UUID | None:
        return self._session.execute(
            select(DailyChallengeModel.id).where(
                DailyChallengeModel.challenge_date == challenge_date,
                DailyChallengeModel.game_type == game_type,
                DailyChallengeModel.mode == mode,
            )
        ).scalar_one_or_none()

    def daily_spec(self, challenge_id: UUID) -> dict[str, Any]:
        return self._session.execute(
            select(DailyChallengeModel.spec).where(DailyChallengeModel.id == challenge_id)
        ).scalar_one()

    def daily_leaderboard_rows(self, challenge_id: UUID) -> Sequence[Row]:
        best_score = func.max(GameModel.score).label("best_score")
        stmt = (
            select(UserModel.id, public_username, UserModel.skin_person_id, best_score)
            .select_from(GameModel)
            .join(UserModel, UserModel.id == GameModel.user_id)
            .where(GameModel.daily_challenge_id == challenge_id, GameModel.finished.is_(True))
            .group_by(UserModel.id, UserModel.username, UserModel.skin_person_id)
            # Ties broken by username so rank and the top-15 cut are stable between requests.
            .order_by(best_score.desc(), func.lower(UserModel.username))
            .limit(15)
        )
        return self._session.execute(stmt).all()

    def daily_streaks(
        self, game_type: str, mode: str, challenge_date: date, user_ids: Sequence[UUID]
    ) -> dict[UUID, int]:
        """For each of `user_ids`, the number of consecutive days up to and including
        `challenge_date` for which that user has a finished daily game of this (game_type, mode) -
        walked backward in Python from a played-days set per user rather than a SQL gaps-and-islands
        query, since this only ever runs over the leaderboard's own small (<=15) user list."""
        if not user_ids:
            return {}
        rows = self._session.execute(
            select(GameModel.user_id, DailyChallengeModel.challenge_date)
            .select_from(GameModel)
            .join(DailyChallengeModel, DailyChallengeModel.id == GameModel.daily_challenge_id)
            .where(
                DailyChallengeModel.game_type == game_type,
                DailyChallengeModel.mode == mode,
                GameModel.finished.is_(True),
                GameModel.user_id.in_(user_ids),
                # Redundant with the join (a daily game is always built from its own challenge's
                # game_type/mode - see DailyGamesService.build_daily), but stated on GameModel too
                # so ix_games_user_type_mode is usable past its leading user_id column: without
                # these the index scan returns *every* game of these users - daily and normal, all
                # six games - and only the join discards them.
                GameModel.game_type == game_type,
                GameModel.mode == mode,
                DailyChallengeModel.challenge_date <= challenge_date,
            )
        ).all()

        return _streaks_by_key(((user_id, day) for user_id, day in rows), challenge_date)

    def daily_streaks_by_mode(self, user_ids: Sequence[UUID], as_of: date) -> dict[tuple[UUID, str, str], int]:
        """Same walk as daily_streaks, generalized over every (game_type, mode) at once instead of
        one - the push-notification scheduler (services/notifications/schedule.py) needs every
        daily mode's streak for a small batch of users per tick, not one leaderboard's worth of
        users for a single mode.

        `as_of` is the caller's to choose deliberately, unlike daily_streaks's callers, which
        always pass "today" (the leaderboard badge's question). The scheduler passes "yesterday" -
        see schedule.py's own docstring for why counting through today here would be wrong for a
        21:00 "you're about to lose your streak" notification."""
        if not user_ids:
            return {}
        rows = self._session.execute(
            select(
                GameModel.user_id,
                DailyChallengeModel.game_type,
                DailyChallengeModel.mode,
                DailyChallengeModel.challenge_date,
            )
            .select_from(GameModel)
            .join(DailyChallengeModel, DailyChallengeModel.id == GameModel.daily_challenge_id)
            .where(
                GameModel.finished.is_(True),
                GameModel.user_id.in_(user_ids),
                DailyChallengeModel.challenge_date <= as_of,
            )
        ).all()

        return _streaks_by_key((((user_id, game_type, mode), day) for user_id, game_type, mode, day in rows), as_of)

    def overall_daily_streak(self, user_id: UUID, today: date) -> int:
        """How many consecutive days `user_id` finished at least one daily, whichever the mode - the
        main menu's badge. Counts through yesterday while today has none finished yet: the streak is
        still alive until the day ends, it just hasn't grown."""
        days = (
            self._session.execute(
                select(DailyChallengeModel.challenge_date)
                .join(GameModel, GameModel.daily_challenge_id == DailyChallengeModel.id)
                .where(
                    GameModel.finished.is_(True),
                    GameModel.user_id == user_id,
                    DailyChallengeModel.challenge_date <= today,
                )
                .distinct()
            )
            .scalars()
            .all()
        )
        as_of = today if today in days else today - timedelta(days=1)
        return _streaks_by_key(((user_id, day) for day in days), as_of).get(user_id, 0)

    def has_played_challenge(self, challenge_id: UUID, user_id: UUID) -> bool:
        return (
            self._session.execute(
                select(GameModel.id).where(GameModel.daily_challenge_id == challenge_id, GameModel.user_id == user_id)
            ).scalar_one_or_none()
            is not None
        )

    def has_finished_challenge(self, challenge_id: UUID, user_id: UUID) -> bool:
        return (
            self._session.execute(
                select(GameModel.id).where(
                    GameModel.daily_challenge_id == challenge_id,
                    GameModel.user_id == user_id,
                    GameModel.finished.is_(True),
                )
            ).scalar_one_or_none()
            is not None
        )

    def challenges_for_date(
        self, today: date, modes: Sequence[tuple[str, str]]
    ) -> dict[tuple[str, str], DailyChallengeModel]:
        return {
            (challenge.game_type, challenge.mode): challenge
            for challenge in self._session.execute(
                select(DailyChallengeModel).where(
                    DailyChallengeModel.challenge_date == today,
                    tuple_(DailyChallengeModel.game_type, DailyChallengeModel.mode).in_(modes),
                )
            ).scalars()
        }

    def games_for_challenges(self, challenge_ids: Sequence[UUID], user_id: UUID) -> dict[UUID, GameModel]:
        if not challenge_ids:
            return {}
        return {
            row.daily_challenge_id: row
            for row in self._session.execute(
                select(GameModel).where(GameModel.daily_challenge_id.in_(challenge_ids), GameModel.user_id == user_id)
            ).scalars()
        }

    def abandon_active(self, game_type: str, mode: str, user_id: UUID) -> None:
        # Marks *every* matching row rather than assuming there's ever only one - self-heals any
        # stray unfinished game left over from before the `abandoned` column existed, or from the
        # documented cross-tab race (two tabs both starting a new game for the same mode).
        rows = (
            self._session.execute(
                select(GameModel).where(
                    GameModel.game_type == game_type,
                    GameModel.mode == mode,
                    GameModel.finished.is_(False),
                    GameModel.abandoned.is_(False),
                    # Starting a normal game must never abandon an in-progress daily of the same
                    # mode (and vice versa) - a daily challenge only ever gets one game per player
                    # in the first place.
                    GameModel.daily_challenge_id.is_(None),
                    GameModel.user_id == user_id,
                )
            )
            .scalars()
            .all()
        )
        for row in rows:
            row.abandoned = True

    def save_new(self, game: BaseGame, user_id: UUID, daily_challenge_id: UUID | None = None) -> None:
        game_row = GameModel(
            id=game.id,
            user_id=user_id,
            game_type=game.game_type,
            mode=game.mode,
            score=game.score,
            finished=game.finished,
            daily_challenge_id=daily_challenge_id,
        )
        game_row.rounds.append(self._round_to_row(game.rounds[0]))
        self._session.add(game_row)
        self._session.commit()

    def save_played_round(self, game: BaseGame, answered_round: BaseRound) -> None:
        # The row was already loaded (and FOR UPDATE-locked) by get_for_update earlier in this same
        # session, so this is served from the session's identity map without another query.
        game_row = self._session.get(GameModel, game.id)
        if game_row is None:
            raise RuntimeError(f"save_played_round called for game {game.id}, which no longer exists")
        game_row.score = game.score
        game_row.finished = game.finished

        round_row = next((r for r in game_row.rounds if r.id == answered_round.id), None)
        if round_row is None:
            raise RuntimeError(f"round {answered_round.id} not found among already-loaded rows of game {game.id}")
        round_row.score_delta = answered_round.score_delta
        round_row.payload = answered_round.to_payload()

        if game.rounds[-1].id != answered_round.id:
            game_row.rounds.append(self._round_to_row(game.rounds[-1]))

        self._session.commit()

    def rollback(self) -> None:
        self._session.rollback()

    @staticmethod
    def _round_to_row(round_: BaseRound) -> RoundModel:
        return RoundModel(
            id=round_.id,
            round_index=round_.round_index,
            score_delta=round_.score_delta,
            payload=round_.to_payload(),
        )


def _streaks_by_key[K](played: Iterable[tuple[K, date]], as_of: date) -> dict[K, int]:
    """For each key with at least one played day, how many consecutive days ending at `as_of` it
    played - walked backward in Python over a played-days set per key."""
    played_days: dict[K, set[date]] = {}
    for key, day in played:
        played_days.setdefault(key, set()).add(day)

    streaks: dict[K, int] = {}
    for key, days in played_days.items():
        streak = 0
        cursor = as_of
        while cursor in days:
            streak += 1
            cursor -= timedelta(days=1)
        streaks[key] = streak
    return streaks
