"""
The game loop every Guessr mode shares. A single photo is shown and the player guesses something
about it. A fixed number of rounds is always played (unlike MoreOrLess, a wrong guess doesn't end the
game early), and the final score is the sum of every round's. See docs/GAMES/GUESSR.md.

A mode is a subclass in its own file (geoguessr.py, dateguessr.py, fullguessr.py) that says which round and which
live content it uses; nothing in here depends on the mode.
"""

from collections.abc import Mapping
from typing import ClassVar, Self
from uuid import UUID, uuid4

from games.base import BaseGame, BaseRound
from games.errors import NotEnoughContentError
from games.guessr.content import GuessrContent, LiveContent, RoundPhotos
from games.guessr.round import MAX_SCORE, GuessrRound

GAME_TYPE = "guessr"
MODE_GEOGUESSR = "geoguessr"
MODE_DATEGUESSR = "dateguessr"
MODE_FULLGUESSR = "fullguessr"

TOTAL_ROUNDS = 5

# Up to this many additional photos are shown alongside a round's main asset (purely decorative -
# the round's answer/score always stay tied to the main asset only). Fewer are shown if fewer
# qualify - a round is never forced to have exactly 5.
MAX_EXTRA_ASSETS = 4


class GuessrGame(BaseGame):
    game_type = GAME_TYPE
    mode: ClassVar[str]
    round_class: ClassVar[type[GuessrRound]]
    live_content_class: ClassVar[type[LiveContent]]
    not_enough_assets_message: ClassVar[str]

    def __init__(
        self,
        id: UUID,
        rounds: list[BaseRound],
        content: GuessrContent,
        score: int = 0,
        finished: bool = False,
        settings: Mapping[str, float] | None = None,
    ) -> None:
        super().__init__(
            id=id,
            game_type=self.game_type,
            mode=self.mode,
            rounds=rounds,
            score=score,
            finished=finished,
            settings=settings,
        )
        self._content = content

    # -- admin-configurable (see games/registry.py) --------------------------------------

    @property
    def total_rounds(self) -> int:
        return int(self._settings.get("total_rounds", TOTAL_ROUNDS))

    def client_config(self) -> dict[str, int | float]:
        # The live round count, so "Round 2 of N" follows an admin override, and the round maximum,
        # so the result colors are relative to what a round can actually score.
        return {
            "total_rounds": self.total_rounds,
            "max_score": int(self._settings.get("max_score", MAX_SCORE)),
        }

    @property
    def _max_extra_assets(self) -> int:
        return int(self._settings.get("max_extra_assets", MAX_EXTRA_ASSETS))

    # -- game loop ------------------------------------------------------------

    @property
    def _shown_asset_ids(self) -> frozenset[UUID]:
        # Flattens every round's shown_entities (main asset + its extras), so an asset already shown
        # this game - whether as a main asset or just as an extra - is never picked again as either.
        return frozenset(id_ for round_ in self.rounds for id_ in round_.shown_entities)

    def _pick_photos(self) -> RoundPhotos | None:
        previous = [round_.asset for round_ in self.rounds]
        return self._content.pick_photos(self._shown_asset_ids, previous, max_extras=self._max_extra_assets)

    def _make_round(self, photos: RoundPhotos) -> GuessrRound:
        asset, extras = photos
        return self.round_class(
            id=uuid4(), game_id=self.id, round_index=len(self.rounds) + 1, asset=asset, extras=extras
        )

    @classmethod
    def start(cls, id: UUID, content: GuessrContent, settings: Mapping[str, float] | None = None) -> Self:
        game = cls(id=id, rounds=[], content=content, settings=settings)
        photos = game._pick_photos()
        if photos is None:
            raise NotEnoughContentError(cls.not_enough_assets_message)
        game.rounds.append(game._make_round(photos))
        return game

    def has_next_round(self) -> bool:
        if self.current_round.round_index >= self.total_rounds:
            return False
        return self._content.has_more(self._shown_asset_ids)

    def create_next_round(self) -> BaseRound:
        photos = self._pick_photos()
        if photos is None:
            raise NotEnoughContentError("no more eligible assets left - has_next_round() should have returned False")
        return self._make_round(photos)
