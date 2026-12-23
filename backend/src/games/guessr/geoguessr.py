"""Guessr's Geoguessr mode: mark on a map where the photo was taken. The score decays with the
great-circle distance to the real place."""

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any
from uuid import UUID

from domain.asset import Asset
from games.guessr.content import EXTRA_CANDIDATE_SAMPLE_SIZE, LiveContent
from games.guessr.game import MODE_GEOGUESSR, GuessrGame
from games.guessr.round import MAX_SCORE, GuessrRound, GuessrSnapshot
from games.shared.scoring import exp_decay_score
from games.shared.serialization import DictCodec

FLAT_SCORE_RADIUS_KM = 1.0
DECAY_KM = 1500.0
EARTH_RADIUS_KM = 6371.0

# How close (great-circle) an extra photo must be to the round's main asset to be shown alongside
# it - see games/guessr/game.py's MAX_EXTRA_ASSETS.
_EXTRA_RADIUS_KM = 0.5


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


@dataclass(frozen=True)
class LatLng(DictCodec):
    latitude: float
    longitude: float


@dataclass(frozen=True)
class LocationSnapshot(GuessrSnapshot):
    id: UUID
    latitude: float
    longitude: float

    @classmethod
    def of(cls, asset: Asset) -> "LocationSnapshot":
        if asset.latitude is None or asset.longitude is None:
            raise ValueError(f"asset {asset.id} has no location")
        return cls(id=asset.id, latitude=asset.latitude, longitude=asset.longitude)


class GeoguessrRound(GuessrRound[LocationSnapshot, LatLng]):
    snapshot_class = LocationSnapshot

    @property
    def distance_km(self) -> float | None:
        if self.guess is None:
            return None
        return haversine_km(self.asset.latitude, self.asset.longitude, self.guess.latitude, self.guess.longitude)

    def calculate_score(self, settings: Mapping[str, float] | None = None) -> int:
        if self.distance_km is None:
            raise RuntimeError("calculate_score() called before BaseGame.play_round set self.guess")
        settings = settings or {}
        flat_zone = settings.get("flat_score_radius_km", FLAT_SCORE_RADIUS_KM)
        decay = settings.get("decay_km", DECAY_KM)
        max_score = int(settings.get("max_score", MAX_SCORE))
        return exp_decay_score(self.distance_km, flat_zone, decay, max_score)

    @staticmethod
    def guess_to_payload(guess: LatLng) -> dict[str, Any]:
        return guess.to_dict()

    @staticmethod
    def guess_from_payload(payload: dict[str, Any]) -> LatLng:
        return LatLng.from_dict(payload)


class GeoguessrLiveContent(LiveContent):
    snapshot_class = LocationSnapshot
    # In km, so rounds don't cluster on the same spot - a library easily has dozens of photos at a
    # single location.
    min_separation = 50.0

    def _query_assets(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[Asset]:
        return self._immich_service.get_assets(
            media_type="photo", with_location=True, randomize=randomize, limit=limit, exclude_ids=exclude_ids
        )

    def _query_extras(self, main: Asset, exclude_ids: frozenset[UUID]) -> list[Asset]:
        """From the same place, in the same month of any year."""
        assert main.latitude is not None and main.longitude is not None
        candidates = self._immich_service.get_assets(
            media_type="photo",
            with_location=True,
            near_km=(main.latitude, main.longitude, _EXTRA_RADIUS_KM),
            local_month=main.local_date.month,
            randomize=True,
            limit=EXTRA_CANDIDATE_SAMPLE_SIZE,
            exclude_ids=exclude_ids,
        )
        # near_km is a coarse bounding-box prefilter (box, not circle) - keep only the ones that are
        # truly within the radius.
        kept = []
        for candidate in candidates:
            assert candidate.latitude is not None and candidate.longitude is not None  # with_location=True
            if haversine_km(main.latitude, main.longitude, candidate.latitude, candidate.longitude) <= _EXTRA_RADIUS_KM:
                kept.append(candidate)
        return kept

    @staticmethod
    def _separation(candidate: Asset, answer: LocationSnapshot) -> float:
        assert candidate.latitude is not None and candidate.longitude is not None
        return haversine_km(candidate.latitude, candidate.longitude, answer.latitude, answer.longitude)


class GeoguessrGame(GuessrGame):
    mode = MODE_GEOGUESSR
    round_class = GeoguessrRound
    live_content_class = GeoguessrLiveContent
    not_enough_assets_message = "not enough located photos in Immich to start a Geoguessr game"
