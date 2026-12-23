"""Guessr's request/response DTOs - see api/dto/__init__.py. Every mode carries a `mode` field (not
just `game_type`) - api/dto/common.py's RoundOut union needs it to tell their round shapes apart."""

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from api.dto.round_dto import RoundDto
from games.base import BaseRound
from games.guessr import (
    GAME_TYPE,
    MODE_DATEGUESSR,
    MODE_FULLGUESSR,
    MODE_GEOGUESSR,
    DateguessrRound,
    FullguessrRound,
    GeoguessrRound,
    LatLng,
    PlaceAndDate,
)


class GeoguessrRoundOut(BaseModel):
    game_type: Literal["guessr"] = GAME_TYPE
    mode: Literal["geoguessr"] = MODE_GEOGUESSR
    id: UUID
    round_index: int
    # Main ("answer") asset first, then up to 4 decorative extras - see games/guessr/game.py's
    # MAX_EXTRA_ASSETS. The guess/actual/score fields below are always about the main asset only.
    asset_ids: list[UUID]
    guess_latitude: float | None
    guess_longitude: float | None
    # Redacted (null) until this round has been answered - same rationale as
    # MoreOrLessRoundOut.candidate_value.
    actual_latitude: float | None
    actual_longitude: float | None
    distance_km: float | None
    score_delta: int | None

    @classmethod
    def from_round(cls, round_: GeoguessrRound) -> "GeoguessrRoundOut":
        answered = round_.answered
        return cls(
            id=round_.id,
            round_index=round_.round_index,
            asset_ids=[round_.asset.id] + [extra.id for extra in round_.extras],
            guess_latitude=round_.guess.latitude if round_.guess else None,
            guess_longitude=round_.guess.longitude if round_.guess else None,
            actual_latitude=round_.asset.latitude if answered else None,
            actual_longitude=round_.asset.longitude if answered else None,
            distance_km=round(round_.distance_km, 3) if answered else None,
            score_delta=round_.score_delta if answered else None,
        )


class GeoguessrPlayRoundIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    def to_domain(self) -> LatLng:
        return LatLng(latitude=self.latitude, longitude=self.longitude)


class DateguessrRoundOut(BaseModel):
    game_type: Literal["guessr"] = GAME_TYPE
    mode: Literal["dateguessr"] = MODE_DATEGUESSR
    id: UUID
    round_index: int
    # Main ("answer") asset first, then up to 4 decorative extras - see
    # GeoguessrRoundOut.asset_ids.
    asset_ids: list[UUID]
    guess_date: date | None
    # Redacted (null) until this round has been answered - same rationale as
    # GeoguessrRoundOut.actual_latitude.
    actual_date: date | None
    days_off: int | None
    score_delta: int | None

    @classmethod
    def from_round(cls, round_: DateguessrRound) -> "DateguessrRoundOut":
        answered = round_.answered
        return cls(
            id=round_.id,
            round_index=round_.round_index,
            asset_ids=[round_.asset.id] + [extra.id for extra in round_.extras],
            guess_date=round_.guess,
            actual_date=round_.asset.date if answered else None,
            days_off=round_.days_off if answered else None,
            score_delta=round_.score_delta if answered else None,
        )


class DateguessrPlayRoundIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: date

    def to_domain(self) -> date:
        return self.date


class FullguessrRoundOut(BaseModel):
    game_type: Literal["guessr"] = GAME_TYPE
    mode: Literal["fullguessr"] = MODE_FULLGUESSR
    id: UUID
    round_index: int
    # Main ("answer") asset first, then up to 4 decorative extras - see
    # GeoguessrRoundOut.asset_ids.
    asset_ids: list[UUID]
    guess_latitude: float | None
    guess_longitude: float | None
    guess_date: date | None
    # Redacted (null) until this round has been answered - same rationale as
    # GeoguessrRoundOut.actual_latitude.
    actual_latitude: float | None
    actual_longitude: float | None
    actual_date: date | None
    distance_km: float | None
    days_off: int | None
    score_delta: int | None

    @classmethod
    def from_round(cls, round_: FullguessrRound) -> "FullguessrRoundOut":
        answered = round_.answered
        return cls(
            id=round_.id,
            round_index=round_.round_index,
            asset_ids=[round_.asset.id] + [extra.id for extra in round_.extras],
            guess_latitude=round_.guess.latitude if round_.guess else None,
            guess_longitude=round_.guess.longitude if round_.guess else None,
            guess_date=round_.guess.date if round_.guess else None,
            actual_latitude=round_.asset.latitude if answered else None,
            actual_longitude=round_.asset.longitude if answered else None,
            actual_date=round_.asset.date if answered else None,
            distance_km=round(round_.distance_km, 3) if answered else None,
            days_off=round_.days_off if answered else None,
            score_delta=round_.score_delta if answered else None,
        )


class FullguessrPlayRoundIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    date: date

    def to_domain(self) -> PlaceAndDate:
        return PlaceAndDate(latitude=self.latitude, longitude=self.longitude, date=self.date)


ROUND_DTOS: dict[type[BaseRound], RoundDto] = {
    GeoguessrRound: RoundDto(GeoguessrPlayRoundIn, GeoguessrRoundOut, has_binary_correctness=False),
    DateguessrRound: RoundDto(DateguessrPlayRoundIn, DateguessrRoundOut, has_binary_correctness=False),
    FullguessrRound: RoundDto(FullguessrPlayRoundIn, FullguessrRoundOut, has_binary_correctness=False),
}
