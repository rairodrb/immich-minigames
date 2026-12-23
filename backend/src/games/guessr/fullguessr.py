"""Guessr's Fullguessr mode: mark both where and when the photo was taken, in one guess. Each half is
scored exactly like in its own mode (geoguessr.py, dateguessr.py) and is worth half the round."""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

from domain.asset import Asset
from games.guessr.content import LiveContent
from games.guessr.dateguessr import MIN_SEPARATION_DAYS, date_score
from games.guessr.game import MODE_FULLGUESSR, GuessrGame
from games.guessr.geoguessr import MIN_SEPARATION_KM, haversine_km, location_score, query_nearby
from games.guessr.round import MAX_SCORE, GuessrRound, GuessrSnapshot
from games.shared.serialization import DictCodec


@dataclass(frozen=True)
class PlaceAndDate(DictCodec):
    latitude: float
    longitude: float
    date: date


@dataclass(frozen=True)
class PlaceAndDateSnapshot(GuessrSnapshot):
    id: UUID
    latitude: float
    longitude: float
    date: date

    @classmethod
    def of(cls, asset: Asset) -> "PlaceAndDateSnapshot":
        if asset.latitude is None or asset.longitude is None:
            raise ValueError(f"asset {asset.id} has no location")
        return cls(id=asset.id, latitude=asset.latitude, longitude=asset.longitude, date=asset.local_date)


class FullguessrRound(GuessrRound[PlaceAndDateSnapshot, PlaceAndDate]):
    snapshot_class = PlaceAndDateSnapshot

    @property
    def distance_km(self) -> float | None:
        if self.guess is None:
            return None
        return haversine_km(self.asset.latitude, self.asset.longitude, self.guess.latitude, self.guess.longitude)

    @property
    def days_off(self) -> int | None:
        if self.guess is None:
            return None
        return abs((self.asset.date - self.guess.date).days)

    def calculate_score(self, settings: Mapping[str, float] | None = None) -> int:
        if self.distance_km is None or self.days_off is None:
            raise RuntimeError("calculate_score() called before BaseGame.play_round set self.guess")
        settings = settings or {}
        max_score = int(settings.get("max_score", MAX_SCORE))
        # The average of what each mode would have given: half the round each, same maximum.
        place = location_score(self.distance_km, settings, max_score)
        when = date_score(self.days_off, settings, max_score)
        return round((place + when) / 2)

    @staticmethod
    def guess_to_payload(guess: PlaceAndDate) -> dict[str, Any]:
        return guess.to_dict()

    @staticmethod
    def guess_from_payload(payload: dict[str, Any]) -> PlaceAndDate:
        return PlaceAndDate.from_dict(payload)


class FullguessrLiveContent(LiveContent):
    snapshot_class = PlaceAndDateSnapshot
    # _separation is already relative to each mode's own minimum.
    min_separation = 1.0

    def _query_assets(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[Asset]:
        return self._immich_service.get_assets(
            media_type="photo", with_location=True, randomize=randomize, limit=limit, exclude_ids=exclude_ids
        )

    def _query_extras(self, main: Asset, exclude_ids: frozenset[UUID]) -> list[Asset]:
        """From the same place on that same day, so none of them hints at a wrong answer."""
        return query_nearby(self._immich_service, main, exclude_ids, local_date=main.local_date)

    @staticmethod
    def _separation(candidate: Asset, answer: PlaceAndDateSnapshot) -> float:
        """The closest of the two answers decides: a photo from the same place years later would
        still give half of the next round away."""
        assert candidate.latitude is not None and candidate.longitude is not None
        km = haversine_km(candidate.latitude, candidate.longitude, answer.latitude, answer.longitude)
        days = abs((candidate.local_date - answer.date).days)
        return min(km / MIN_SEPARATION_KM, days / MIN_SEPARATION_DAYS)


class FullguessrGame(GuessrGame):
    mode = MODE_FULLGUESSR
    round_class = FullguessrRound
    live_content_class = FullguessrLiveContent
    not_enough_assets_message = "not enough located photos in Immich to start a Fullguessr game"
