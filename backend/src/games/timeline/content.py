"""Where Timeline's cards come from: live Immich queries (LiveContent, one subclass per mode -
pictures.py, persons.py) vs. a frozen daily spec (games/timeline/daily.py's ScriptedContent).
games/timeline/game.py's TimelineGame never knows which."""

from abc import ABC, abstractmethod
from datetime import date
from typing import ClassVar, Protocol
from uuid import UUID

from games.ports import ContentQueries
from games.shared.picking import pick_spread_asset
from games.timeline.round import CardSnapshot

# How many random cards to sample when looking for one far enough from every card already on the
# board - see games/shared/picking.py's pick_spread_asset.
_CANDIDATE_SAMPLE_SIZE = 10


class TimelineContent(Protocol):
    def pick_card(
        self, exclude_ids: frozenset[UUID], board_dates: list[date], *, min_separation_days: int
    ) -> CardSnapshot | None:
        """The next card to draw, excluding `exclude_ids` and preferring one at least
        `min_separation_days` from every date already on the board (see games/shared/picking.py's
        pick_spread_asset) - None when no eligible card is left."""
        ...

    def has_more(self, exclude_ids: frozenset[UUID]) -> bool:
        """Whether another card is available, without actually picking one - used by
        has_next_round() so it doesn't have to look at a guess to decide (unlike MoreOrLess's
        chain, this game's next card doesn't depend on what was guessed)."""
        ...


class LiveContent(ABC):
    """Normal play - samples eligible cards straight from Immich."""

    # Whether a daily that runs out of cards before its chain_length is fine as it is, rather than a
    # sign that there isn't enough content.
    daily_may_run_short: ClassVar[bool] = False

    def __init__(self, immich_service: ContentQueries) -> None:
        self._immich_service = immich_service

    @abstractmethod
    def _query_cards(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[CardSnapshot]:
        """Everything this mode can deal as a card."""

    @staticmethod
    def _separation(candidate: CardSnapshot, board_date: date) -> float:
        return abs((candidate.date - board_date).days)

    def pick_card(
        self, exclude_ids: frozenset[UUID], board_dates: list[date], *, min_separation_days: int
    ) -> CardSnapshot | None:
        candidates = self._query_cards(exclude_ids, limit=_CANDIDATE_SAMPLE_SIZE, randomize=True)
        return pick_spread_asset(candidates, board_dates, self._separation, min_separation_days)

    def has_more(self, exclude_ids: frozenset[UUID]) -> bool:
        # Cheap existence check - pick_card()'s separation-aware pick always succeeds as long as the
        # candidate pool isn't empty (see pick_spread_asset's fallback), so this is consistent with
        # it without needing to sample _CANDIDATE_SAMPLE_SIZE rows twice.
        return bool(self._query_cards(exclude_ids, limit=1, randomize=False))
