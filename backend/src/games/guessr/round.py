"""GuessrRound - what every mode's round has in common: the frozen photos, and one guess about the
main one. What the snapshot holds, what a guess is and how it scores are each mode's own."""

from abc import ABC, abstractmethod
from typing import Any, ClassVar, Self
from uuid import UUID

from domain.asset import Asset
from games.base import BaseRound
from games.shared.serialization import DictCodec

MAX_SCORE = 5000


class GuessrSnapshot(DictCodec, ABC):
    """An asset's id and answer frozen at the moment a round was created - not a live query result,
    so a round's answer stays stable even if the underlying Immich data changes later."""

    id: UUID

    @classmethod
    @abstractmethod
    def of(cls, asset: Asset) -> Self: ...


class GuessrRound[Snapshot: GuessrSnapshot, Guess](BaseRound, ABC):
    snapshot_class: ClassVar[type[GuessrSnapshot]]

    def __init__(
        self,
        id: UUID,
        game_id: UUID,
        round_index: int,
        asset: Snapshot,
        extras: list[Snapshot] | None = None,
    ) -> None:
        extras = extras or []
        super().__init__(id, game_id, round_index, shown_entities=[asset.id] + [extra.id for extra in extras])
        self.asset = asset
        self.extras = extras
        self.guess: Guess | None = None

    @staticmethod
    @abstractmethod
    def guess_to_payload(guess: Guess) -> Any: ...

    @staticmethod
    @abstractmethod
    def guess_from_payload(payload: Any) -> Guess: ...

    def to_payload(self) -> dict[str, Any]:
        return {
            "asset": self.asset.to_dict(),
            "extras": [extra.to_dict() for extra in self.extras],
            "guess": self.guess_to_payload(self.guess) if self.guess is not None else None,
        }

    @classmethod
    def from_payload(
        cls, id: UUID, game_id: UUID, round_index: int, payload: dict[str, Any], score_delta: int | None
    ) -> Self:
        round_ = cls(
            id=id,
            game_id=game_id,
            round_index=round_index,
            asset=cls.snapshot_class.from_dict(payload["asset"]),
            extras=[cls.snapshot_class.from_dict(extra) for extra in payload.get("extras", [])],
        )
        round_.guess = cls.guess_from_payload(payload["guess"]) if payload["guess"] else None
        round_.score_delta = score_delta
        return round_
