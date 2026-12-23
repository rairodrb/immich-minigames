"""Contract-only module (no logic) for daily games. Each `<game>/daily.py` implements this Protocol
so services/daily/challenge_service.py and services/game_factory.py can generate and replay a daily
challenge for any game without knowing that game's own content/picking logic. Structurally, an
implementation is the `<game>/daily.py` module itself (its three top-level functions), not a class
instance - games/definition.py's `ModeDefinition.daily` holds the module directly.
"""

from dataclasses import dataclass
from typing import Any, Literal, Protocol
from uuid import UUID

from games.ports import ContentQueries, SimilarityQueries


@dataclass(frozen=True)
class DailyAnswer:
    """What everyone had to guess in a daily whose whole game is a single mystery target."""

    kind: Literal["person", "album"]
    id: UUID
    name: str


class DailySupport(Protocol):
    @staticmethod
    def build_spec(mode: str, immich_service: ContentQueries, settings: dict[str, float]) -> dict[str, Any]:
        """Generates one day's shared content for this (game_type, mode) by driving a throwaway
        instance of this game's own start()/create_next_round() - the same picking logic (candidate
        sampling, spread/separation, weighted target selection) a normal game already uses, never
        reimplemented here. Raises games.errors.NotEnoughContentError if the library doesn't have
        enough content. `immich_service` is usually an exclusion wrapper (the cross-day no-repeat
        window, open reports), not a bare ImmichService."""
        ...

    @staticmethod
    def exclusion_ids(spec: dict[str, Any]) -> set[UUID]:
        """Which ids from an already-generated spec should be excluded from a future day's
        challenge of the same (game_type, mode) - only the *answer* content, never decorative
        extras."""
        ...

    @staticmethod
    def game_kwargs(
        mode: str,
        spec: dict[str, Any],
        settings: dict[str, float],
        *,
        rounds_played: int,
        immich_service: ContentQueries,
        ml_service: SimilarityQueries,
    ) -> dict[str, Any]:
        """Constructor/start() kwargs for this game's own class (the *same* class a normal game
        uses), sourcing content from the frozen `spec`/`settings` instead of live Immich queries or
        live admin settings. `rounds_played` is how many rounds already exist (0 right before
        calling .start(), or len(persisted rounds) when reconstructing an in-progress game) - only
        a game whose scripted source needs to resume mid-sequence (MoreOrLess's chain,
        Guessr/WhosThatPerson's rounds_spec index) actually uses it."""
        ...
