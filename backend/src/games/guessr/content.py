"""Where a round's photos come from: live Immich queries for a normal game (LiveContent, one subclass
per mode) or a frozen daily spec (ScriptedContent). The game never knows which."""

from abc import ABC, abstractmethod
from typing import Any, ClassVar, Protocol
from uuid import UUID

from domain.asset import Asset
from games.guessr.round import GuessrSnapshot
from games.ports import ContentQueries
from games.shared.picking import pick_spread_asset

# How many random photos to sample when looking for one far enough from every previous round's
# answer - see games/shared/picking.py's pick_spread_asset. Not required for correctness (falls
# back to the first candidate if none qualifies) - just keeps rounds spread out instead of
# clustering on near-duplicate answers.
_CANDIDATE_SAMPLE_SIZE = 10

# How many random candidates to sample when looking for extras - mirrors _CANDIDATE_SAMPLE_SIZE's
# rationale.
EXTRA_CANDIDATE_SAMPLE_SIZE = 10

# A round's main photo and the decorative ones shown with it.
RoundPhotos = tuple[GuessrSnapshot, list[GuessrSnapshot]]


class GuessrContent(Protocol):
    def pick_photos(
        self, exclude_ids: frozenset[UUID], previous: list[GuessrSnapshot], *, max_extras: int
    ) -> RoundPhotos | None:
        """The next round's photos, none of them in `exclude_ids`, with the main one preferably far
        from every answer in `previous` - None when no eligible photo is left."""
        ...

    def has_more(self, exclude_ids: frozenset[UUID]) -> bool:
        """Whether another round's worth of content is available, without actually picking it -
        used by has_next_round() so it doesn't have to look at a guess to decide (this game's
        rounds are guess-independent, unlike MoreOrLess's chain)."""
        ...


class LiveContent(ABC):
    """Normal play - samples eligible photos straight from Immich."""

    snapshot_class: ClassVar[type[GuessrSnapshot]]
    # How far a new round's answer should be from every previous one, in _separation's unit.
    min_separation: ClassVar[float]

    def __init__(self, immich_service: ContentQueries) -> None:
        self._immich_service = immich_service

    @abstractmethod
    def _query_assets(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[Asset]:
        """Photos that can be a round's main one."""

    @abstractmethod
    def _query_extras(self, main: Asset, exclude_ids: frozenset[UUID]) -> list[Asset]:
        """Photos related enough to `main` to be shown with it."""

    @staticmethod
    @abstractmethod
    def _separation(candidate: Asset, answer: Any) -> float:
        """How different two rounds' answers are."""

    def pick_photos(
        self, exclude_ids: frozenset[UUID], previous: list[GuessrSnapshot], *, max_extras: int
    ) -> RoundPhotos | None:
        candidates = self._query_assets(exclude_ids, limit=_CANDIDATE_SAMPLE_SIZE, randomize=True)
        main = pick_spread_asset(candidates, previous, self._separation, self.min_separation)
        if main is None:
            return None
        extras = self._query_extras(main, exclude_ids | {main.id})[:max_extras]
        return self.snapshot_class.of(main), [self.snapshot_class.of(extra) for extra in extras]

    def has_more(self, exclude_ids: frozenset[UUID]) -> bool:
        # Cheap existence check - pick_photos()'s separation-aware pick always succeeds as long as
        # the candidate pool isn't empty (see pick_spread_asset's fallback), so this is consistent
        # with it without needing to sample _CANDIDATE_SAMPLE_SIZE rows twice.
        return bool(self._query_assets(exclude_ids, limit=1, randomize=False))


class ScriptedContent:
    """Replays a pre-generated `daily_challenges.spec['rounds']`. `next_index` resumes mid-game when
    reconstructing an in-progress daily game (see daily.py's game_kwargs)."""

    def __init__(
        self, snapshot_class: type[GuessrSnapshot], rounds_spec: list[dict[str, Any]], next_index: int = 0
    ) -> None:
        self._snapshot_class = snapshot_class
        self._rounds_spec = rounds_spec
        self._next_index = next_index

    def pick_photos(
        self, exclude_ids: frozenset[UUID], previous: list[GuessrSnapshot], *, max_extras: int
    ) -> RoundPhotos | None:
        if self._next_index >= len(self._rounds_spec):
            return None
        spec = self._rounds_spec[self._next_index]
        self._next_index += 1
        from_dict = self._snapshot_class.from_dict
        return from_dict(spec["main"]), [from_dict(extra) for extra in spec["extras"]]

    def has_more(self, exclude_ids: frozenset[UUID]) -> bool:
        return self._next_index < len(self._rounds_spec)
