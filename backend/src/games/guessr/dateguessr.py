"""Guessr's Dateguessr mode: mark on a timeline the day the photo was taken. The score decays with the
days between the guess and the real date."""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from domain.asset import Asset
from games.guessr.content import EXTRA_CANDIDATE_SAMPLE_SIZE, LiveContent
from games.guessr.game import MODE_DATEGUESSR, GuessrGame
from games.guessr.round import MAX_SCORE, GuessrRound, GuessrSnapshot
from games.shared.scoring import exp_decay_score

FLAT_SCORE_DAYS = 0
DECAY_DAYS = 500.0

# How far apart two rounds' dates should be, so they don't end up testing near-duplicate ones.
MIN_SEPARATION_DAYS = 100


def date_score(days_off: int, settings: Mapping[str, float], max_score: int) -> int:
    flat_zone = settings.get("flat_score_days", FLAT_SCORE_DAYS)
    decay = settings.get("decay_days", DECAY_DAYS)
    return exp_decay_score(days_off, flat_zone, decay, max_score)


@dataclass(frozen=True)
class DateSnapshot(GuessrSnapshot):
    """The `date` field's annotation resolves to the `date` type at class-definition time despite
    sharing its name (no value is bound to `date` in the class namespace by an annotation-only
    statement) - DictCodec.from_dict's `f.type is date` check works correctly, confirmed by this
    game's round-trip test."""

    id: UUID
    date: date

    @classmethod
    def of(cls, asset: Asset) -> "DateSnapshot":
        # Local calendar day, not the UTC day of file_created_at - the guess is compared day-exact,
        # so a photo taken late in the local evening must not read as the next (UTC) day. See
        # domain/asset.py's local_date.
        return cls(id=asset.id, date=asset.local_date)


class DateguessrRound(GuessrRound[DateSnapshot, date]):
    snapshot_class = DateSnapshot

    @property
    def days_off(self) -> int | None:
        if self.guess is None:
            return None
        return abs((self.asset.date - self.guess).days)

    def calculate_score(self, settings: Mapping[str, float] | None = None) -> int:
        if self.days_off is None:
            raise RuntimeError("calculate_score() called before BaseGame.play_round set self.guess")
        settings = settings or {}
        return date_score(self.days_off, settings, int(settings.get("max_score", MAX_SCORE)))

    @staticmethod
    def guess_to_payload(guess: date) -> str:
        return guess.isoformat()

    @staticmethod
    def guess_from_payload(payload: str) -> date:
        return date.fromisoformat(payload)


class DateguessrLiveContent(LiveContent):
    snapshot_class = DateSnapshot
    min_separation = MIN_SEPARATION_DAYS

    def _query_assets(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[Asset]:
        return self._immich_service.get_assets(
            media_type="photo", randomize=randomize, limit=limit, exclude_ids=exclude_ids
        )

    def _query_extras(self, main: Asset, exclude_ids: frozenset[UUID]) -> list[Asset]:
        """From that same day."""
        return self._immich_service.get_assets(
            media_type="photo",
            local_date=main.local_date,
            randomize=True,
            limit=EXTRA_CANDIDATE_SAMPLE_SIZE,
            exclude_ids=exclude_ids,
        )

    @staticmethod
    def _separation(candidate: Asset, answer: DateSnapshot) -> float:
        return abs((candidate.local_date - answer.date).days)


class DateguessrGame(GuessrGame):
    mode = MODE_DATEGUESSR
    round_class = DateguessrRound
    live_content_class = DateguessrLiveContent
    not_enough_assets_message = "not enough photos in Immich to start a Dateguessr game"
