"""Keeping entities out of a game's content: a ContentQueries wrapper that widens every sampling
query's exclusion with two `Exclusions` values, and otherwise forwards each query unchanged.

- `hard` - never relaxed. The daily's cross-day no-repeat window (an empty pool there is real
  content exhaustion; DailyChallengeService handles it with its own outer retry).
- `soft` - relaxed once if it empties a sample: open reports. A report is a best-effort nudge, not
  a guarantee that could stall a game just because its whole remaining pool happens to be
  reported. The retry keeps `hard` and the caller's own exclusion.

A lookup by `ids=` (resolving a guess, a previous round's subject) is never filtered: a reported
entity must stay guessable/searchable even while it's kept from being the thing to guess.

Named-face sampling (Who'sThatPerson) applies `hard` to assets only - the window is about which
photo was shown, never about hiding one person's face - and `soft` to both. The co-occurrence pool
(Trivium's photos_together candidates) applies `soft` only: it lists the alternatives a player
sees, where a reported name doesn't belong, but the window is about subjects, not alternatives.

Wrappers compose by merging, not nesting: `with_exclusions(source, ...)` on an already-wrapped
source returns one wrapper over the same inner service with both sets united."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from domain.album import Album
from domain.asset import Asset
from domain.face import Face
from domain.person import Person
from games.ports import ContentQueries, LocationField, MediaType

_NO_IDS: frozenset[UUID] = frozenset()


@dataclass(frozen=True)
class Exclusions:
    """Ids to keep out, by entity kind - one flat set wouldn't do, since an asset and a person could
    in principle share a UUID."""

    asset_ids: frozenset[UUID] = _NO_IDS
    person_ids: frozenset[UUID] = _NO_IDS
    album_ids: frozenset[UUID] = _NO_IDS

    @classmethod
    def everywhere(cls, ids: frozenset[UUID]) -> "Exclusions":
        """The same ids for every entity kind - for a set that doesn't distinguish them."""
        return cls(asset_ids=ids, person_ids=ids, album_ids=ids)

    def __or__(self, other: "Exclusions") -> "Exclusions":
        return Exclusions(
            asset_ids=self.asset_ids | other.asset_ids,
            person_ids=self.person_ids | other.person_ids,
            album_ids=self.album_ids | other.album_ids,
        )

    def __bool__(self) -> bool:
        return bool(self.asset_ids or self.person_ids or self.album_ids)


NO_EXCLUSIONS = Exclusions()


class ExcludingContentQueries:
    def __init__(
        self, inner: ContentQueries, *, hard: Exclusions = NO_EXCLUSIONS, soft: Exclusions = NO_EXCLUSIONS
    ) -> None:
        self._inner = inner
        self._hard = hard
        self._soft = soft

    def with_exclusions(
        self, *, hard: Exclusions = NO_EXCLUSIONS, soft: Exclusions = NO_EXCLUSIONS
    ) -> "ExcludingContentQueries":
        return ExcludingContentQueries(self._inner, hard=self._hard | hard, soft=self._soft | soft)

    # -- sampling: widened -----------------------------------------------------------------------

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
        exclude_ids: frozenset[UUID] = _NO_IDS,
    ) -> list[Asset]:
        def query(excluded: frozenset[UUID]) -> list[Asset]:
            return self._inner.get_assets(
                media_type=media_type,
                with_location=with_location,
                date_from=date_from,
                date_to=date_to,
                local_date=local_date,
                local_month=local_month,
                near_km=near_km,
                randomize=randomize,
                limit=limit,
                ids=ids,
                exclude_ids=excluded,
            )

        if ids is not None:
            return query(exclude_ids)
        return self._sample(query, exclude_ids | self._hard.asset_ids, self._soft.asset_ids)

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
        exclude_ids: frozenset[UUID] = _NO_IDS,
    ) -> list[Person]:
        def query(excluded: frozenset[UUID]) -> list[Person]:
            return self._inner.get_persons(
                named_only=named_only,
                with_birthdate=with_birthdate,
                min_asset_count=min_asset_count,
                name_query=name_query,
                ids=ids,
                randomize=randomize,
                asset_count_weight=asset_count_weight,
                limit=limit,
                exclude_ids=excluded,
            )

        if ids is not None:
            return query(exclude_ids)
        return self._sample(query, exclude_ids | self._hard.person_ids, self._soft.person_ids)

    def get_albums(
        self,
        *,
        ids: frozenset[UUID] | None = None,
        name_query: str | None = None,
        min_asset_count: int | None = None,
        randomize: bool = False,
        asset_count_weight: float | None = None,
        limit: int = 1,
        exclude_ids: frozenset[UUID] = _NO_IDS,
    ) -> list[Album]:
        def query(excluded: frozenset[UUID]) -> list[Album]:
            return self._inner.get_albums(
                ids=ids,
                name_query=name_query,
                min_asset_count=min_asset_count,
                randomize=randomize,
                asset_count_weight=asset_count_weight,
                limit=limit,
                exclude_ids=excluded,
            )

        if ids is not None:
            return query(exclude_ids)
        return self._sample(query, exclude_ids | self._hard.album_ids, self._soft.album_ids)

    def get_random_asset_with_named_faces(
        self, *, exclude_asset_ids: frozenset[UUID] = _NO_IDS, exclude_person_ids: frozenset[UUID] = _NO_IDS
    ) -> list[Face]:
        assets = exclude_asset_ids | self._hard.asset_ids
        result = self._inner.get_random_asset_with_named_faces(
            exclude_asset_ids=assets | self._soft.asset_ids,
            exclude_person_ids=exclude_person_ids | self._soft.person_ids,
        )
        if not result and (self._soft.asset_ids or self._soft.person_ids):
            result = self._inner.get_random_asset_with_named_faces(
                exclude_asset_ids=assets, exclude_person_ids=exclude_person_ids
            )
        return result

    def has_named_faces_asset(
        self, *, exclude_asset_ids: frozenset[UUID] = _NO_IDS, exclude_person_ids: frozenset[UUID] = _NO_IDS
    ) -> bool:
        assets = exclude_asset_ids | self._hard.asset_ids
        result = self._inner.has_named_faces_asset(
            exclude_asset_ids=assets | self._soft.asset_ids,
            exclude_person_ids=exclude_person_ids | self._soft.person_ids,
        )
        if not result and (self._soft.asset_ids or self._soft.person_ids):
            result = self._inner.has_named_faces_asset(exclude_asset_ids=assets, exclude_person_ids=exclude_person_ids)
        return result

    def get_top_co_occurring_persons(
        self, person_id: UUID, *, limit: int = 3, exclude_ids: frozenset[UUID] = _NO_IDS
    ) -> list[tuple[UUID, str, int]]:
        def query(excluded: frozenset[UUID]) -> list[tuple[UUID, str, int]]:
            return self._inner.get_top_co_occurring_persons(person_id, limit=limit, exclude_ids=excluded)

        return self._sample(query, exclude_ids, self._soft.person_ids)

    @staticmethod
    def _sample[T](
        query: Callable[[frozenset[UUID]], list[T]], kept: frozenset[UUID], soft: frozenset[UUID]
    ) -> list[T]:
        result = query(kept | soft)
        if not result and soft:
            result = query(kept)
        return result

    # -- per-id lookups and library-wide facts: forwarded unchanged ------------------------------

    def get_distinct_locations(self, field: LocationField) -> list[str]:
        return self._inner.get_distinct_locations(field)

    def get_person_first_asset_date(self, person_id: UUID) -> date | None:
        return self._inner.get_person_first_asset_date(person_id)

    def get_birth_year_range(self) -> tuple[int, int] | None:
        return self._inner.get_birth_year_range()

    def get_first_asset_year_range(self) -> tuple[int, int] | None:
        return self._inner.get_first_asset_year_range()

    def get_assets_together_count(self, person_a_id: UUID, person_b_id: UUID) -> int:
        return self._inner.get_assets_together_count(person_a_id, person_b_id)

    def get_album_first_asset_date(self, album_id: UUID) -> date | None:
        return self._inner.get_album_first_asset_date(album_id)

    def get_album_named_face_counts(self, album_id: UUID) -> list[tuple[UUID, str, int]]:
        return self._inner.get_album_named_face_counts(album_id)

    def get_persons_present_in_album(self, album_id: UUID, person_ids: frozenset[UUID]) -> frozenset[UUID]:
        return self._inner.get_persons_present_in_album(album_id, person_ids)


def with_exclusions(
    source: ContentQueries, *, hard: Exclusions = NO_EXCLUSIONS, soft: Exclusions = NO_EXCLUSIONS
) -> ContentQueries:
    """`source` with these exclusions added - merged into it if it's already a wrapper, so the
    result is always a single layer over the real service."""
    if not hard and not soft:
        return source
    if isinstance(source, ExcludingContentQueries):
        return source.with_exclusions(hard=hard, soft=soft)
    return ExcludingContentQueries(source, hard=hard, soft=soft)
