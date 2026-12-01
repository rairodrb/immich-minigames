"""What games/ needs from the outside world, declared here so no game imports services/: the
Immich queries a game makes and the ML similarity lookups Immichdle's clues use. services/
implements these structurally (ImmichService, MLService) and re-exports them for its own callers."""

from datetime import date
from typing import Literal, Protocol
from uuid import UUID

from domain.album import Album
from domain.asset import Asset
from domain.face import Face
from domain.person import Person

MediaType = Literal["photo", "video", "any"]
LocationField = Literal["city", "country"]


class ContentQueries(Protocol):
    """Every Immich query a game makes - picking a round's content (LiveContent/CandidateProvider
    classes, each daily.py's build_spec) and the per-guess clue lookups. ImmichService satisfies it
    structurally, and so do the content wrappers (services/excluding_content_queries.py, Trivium's
    PooledContentQueries) and the tests' in-memory fakes."""

    def get_assets(
        self,
        *,
        media_type: MediaType = "any",
        with_location: bool | None = None,
        date_from: date | None = None,
        date_to: date | None = None,
        local_date: date | None = None,
        local_month: int | None = None,
        near_km: tuple[float, float, float] | None = None,
        randomize: bool = False,
        limit: int = 1,
        ids: frozenset[UUID] | None = None,
        exclude_ids: frozenset[UUID] = frozenset(),
    ) -> list[Asset]: ...

    def get_distinct_locations(self, field: LocationField) -> list[str]: ...

    def get_persons(
        self,
        *,
        named_only: bool = True,
        with_birthdate: bool | None = None,
        min_asset_count: int | None = None,
        name_query: str | None = None,
        ids: frozenset[UUID] | None = None,
        randomize: bool = False,
        asset_count_weight: float | None = None,
        limit: int = 1,
        exclude_ids: frozenset[UUID] = frozenset(),
    ) -> list[Person]: ...

    def get_albums(
        self,
        *,
        ids: frozenset[UUID] | None = None,
        name_query: str | None = None,
        min_asset_count: int | None = None,
        randomize: bool = False,
        asset_count_weight: float | None = None,
        limit: int = 1,
        exclude_ids: frozenset[UUID] = frozenset(),
    ) -> list[Album]: ...

    def get_random_asset_with_named_faces(
        self,
        *,
        exclude_asset_ids: frozenset[UUID] = frozenset(),
        exclude_person_ids: frozenset[UUID] = frozenset(),
    ) -> list[Face]: ...

    def has_named_faces_asset(
        self,
        *,
        exclude_asset_ids: frozenset[UUID] = frozenset(),
        exclude_person_ids: frozenset[UUID] = frozenset(),
    ) -> bool: ...

    def get_person_first_asset_date(self, person_id: UUID) -> date | None: ...

    def get_birth_year_range(self) -> tuple[int, int] | None: ...

    def get_first_asset_year_range(self) -> tuple[int, int] | None: ...

    def get_assets_together_count(self, person_a_id: UUID, person_b_id: UUID) -> int: ...

    def get_top_co_occurring_persons(
        self, person_id: UUID, *, limit: int = 3, exclude_ids: frozenset[UUID] = frozenset()
    ) -> list[tuple[UUID, str, int]]: ...

    def get_album_first_asset_date(self, album_id: UUID) -> date | None: ...

    def get_album_named_face_counts(self, album_id: UUID) -> list[tuple[UUID, str, int]]: ...

    def get_persons_present_in_album(self, album_id: UUID, person_ids: frozenset[UUID]) -> frozenset[UUID]: ...


class SimilarityQueries(Protocol):
    """Immich-ML-backed similarity between two people's faces / two albums' photos - None when
    either side has nothing to compare (see services/ml_service.py)."""

    def face_similarity(self, person_a_id: UUID, person_b_id: UUID) -> float | None: ...

    def album_similarity(self, album_a_id: UUID, album_b_id: UUID) -> float | None: ...
