"""Trivium question types that draw a subject from one query and compare it against a "universe"
from another - a year range, a list of distinct places, a candidate pool. In live play and in the
daily, the subject query goes through the exclusion wrappers
(_ReportsExcludingImmichService(_ExcludingImmichService(immich)), the same nesting the daily
builds) while some universe queries pass straight through __getattr__, unfiltered - so the two
can disagree. Each test here builds one such disagreement on purpose and checks the type either
sits the round out (None) or still produces a well-formed question: never a hang, never an
assert. In-memory double, no Immich data needed."""

import random
from dataclasses import dataclass, field
from datetime import date, datetime
from uuid import UUID, uuid4

import pytest

from domain.asset import Asset
from domain.person import Person
from games.trivium.questions.base import GeneratedQuestion
from games.trivium.questions.birthday_year import BirthYearQuestion
from games.trivium.questions.location_city import LocationCityQuestion
from games.trivium.questions.location_country import LocationCountryQuestion
from games.trivium.questions.mixed_face_to_name import MixedFaceToNameQuestion
from games.trivium.questions.mixed_name_to_face import MixedNameToFaceQuestion
from games.trivium.questions.photos_first_asset_year import PhotosFirstAssetYearQuestion
from games.trivium.questions.photos_together import PhotosTogetherQuestion
from games.trivium.questions.photos_total_assets import PhotosTotalAssetsQuestion
from services.daily_challenge_service import _ExcludingImmichService
from services.reports_service import ReportExclusions, _ReportsExcludingImmichService


def _person(name: str, *, birth_date: date | None = None, asset_count: int = 0) -> Person:
    return Person(id=uuid4(), name=name, birth_date=birth_date, asset_count=asset_count)


def _asset(*, country: str | None = None, city: str | None = None) -> Asset:
    return Asset(
        id=uuid4(),
        type="IMAGE",
        file_created_at=datetime(2020, 1, 1),
        local_date=date(2020, 1, 1),
        original_file_name="",
        width=None,
        height=None,
        is_favorite=False,
        latitude=0.0,
        longitude=0.0,
        city=city,
        state=None,
        country=country,
    )


@dataclass
class _FakeImmich:
    """ContentQueries double. The sampling methods (the ones the wrappers override) filter by
    ids/exclude_ids like the real ones; the "universe" methods return whatever the test sets,
    regardless of the people/assets above - that independence is the point."""

    persons: list[Person] = field(default_factory=list)
    assets: list[Asset] = field(default_factory=list)
    birth_year_range: tuple[int, int] | None = None
    first_asset_year_range: tuple[int, int] | None = None
    first_asset_dates: dict[UUID, date] = field(default_factory=dict)
    distinct_locations: dict[str, list[str]] = field(default_factory=dict)
    co_occurrence: dict[UUID, list[tuple[UUID, str, int]]] = field(default_factory=dict)

    def get_persons(
        self,
        *,
        named_only: bool = True,
        with_birthdate: bool | None = None,
        randomize: bool = False,
        limit: int = 1,
        ids: frozenset[UUID] | None = None,
        exclude_ids: frozenset[UUID] = frozenset(),
    ) -> list[Person]:
        pool = [p for p in self.persons if p.id not in exclude_ids]
        if ids is not None:
            pool = [p for p in pool if p.id in ids]
        if with_birthdate is True:
            pool = [p for p in pool if p.birth_date is not None]
        if randomize:
            pool = random.sample(pool, len(pool))
        return pool[:limit]

    def get_assets(
        self,
        *,
        media_type: str = "any",
        with_location: bool | None = None,
        randomize: bool = False,
        limit: int = 1,
        ids: frozenset[UUID] | None = None,
        exclude_ids: frozenset[UUID] = frozenset(),
    ) -> list[Asset]:
        pool = [a for a in self.assets if a.id not in exclude_ids]
        if ids is not None:
            pool = [a for a in pool if a.id in ids]
        if randomize:
            pool = random.sample(pool, len(pool))
        return pool[:limit]

    def get_birth_year_range(self) -> tuple[int, int] | None:
        return self.birth_year_range

    def get_first_asset_year_range(self) -> tuple[int, int] | None:
        return self.first_asset_year_range

    def get_person_first_asset_date(self, person_id: UUID) -> date | None:
        return self.first_asset_dates.get(person_id)

    def get_distinct_locations(self, field: str) -> list[str]:
        return self.distinct_locations.get(field, [])

    def get_top_co_occurring_persons(
        self, person_id: UUID, *, limit: int = 3, exclude_ids: frozenset[UUID] = frozenset()
    ) -> list[tuple[UUID, str, int]]:
        return [row for row in self.co_occurrence.get(person_id, []) if row[0] not in exclude_ids][:limit]


def _wrapped(fake: _FakeImmich, *, reported: ReportExclusions | None = None) -> _ReportsExcludingImmichService:
    # An unrelated id in the no-repeat window so the inner wrapper actually adds something.
    window = _ExcludingImmichService(fake, frozenset({uuid4()}))  # type: ignore[arg-type]
    return _ReportsExcludingImmichService(window, reported or ReportExclusions())


def _assert_well_formed(question: GeneratedQuestion | None, correct: object) -> None:
    assert question is not None
    assert len(question.alternatives) == 4
    assert len({repr(a) for a in question.alternatives}) == 4
    assert question.alternatives[question.correct_index] == correct


def _run(question_type, service, times: int = 50) -> list[GeneratedQuestion | None]:
    # Several runs: every type samples at random, and a disagreement often only bites on some draws.
    return [question_type.generate(service, frozenset()) for _ in range(times)]


class TestYearOutsideTheLibraryRange:
    def test_birthday_year_subject_born_outside_the_birth_year_range(self) -> None:
        subject = _person("Ana", birth_date=date(1950, 6, 1))
        fake = _FakeImmich(persons=[subject], birth_year_range=(1985, 1990))

        for question in _run(BirthYearQuestion(), _wrapped(fake)):
            _assert_well_formed(question, 1950)

    def test_photos_first_asset_year_subject_outside_the_first_asset_range(self) -> None:
        subject = _person("Ana")
        fake = _FakeImmich(
            persons=[subject],
            first_asset_dates={subject.id: date(2001, 3, 3)},
            first_asset_year_range=(2015, 2016),
        )

        for question in _run(PhotosFirstAssetYearQuestion(), _wrapped(fake)):
            _assert_well_formed(question, 2001)


@pytest.mark.parametrize(
    ("question_type", "field_name"), [(LocationCountryQuestion(), "country"), (LocationCityQuestion(), "city")]
)
class TestLocationMissingFromDistinctList:
    def test_subject_value_missing_from_the_distinct_list(self, question_type, field_name) -> None:
        subject = _asset(**{field_name: "Nowhere"})
        fake = _FakeImmich(assets=[subject], distinct_locations={field_name: ["A", "B", "C", "D"]})

        for question in _run(question_type, _wrapped(fake)):
            _assert_well_formed(question, "Nowhere")

    def test_previous_subjects_are_still_resolved_through_both_wrappers(self, question_type, field_name) -> None:
        # The anti-repetition lookup is an `ids=` query: the reports wrapper lets it through, the
        # no-repeat window doesn't - a subject used earlier this game is never in the window, so
        # it must still resolve and steer the pick away from repeating its value.
        previous = _asset(**{field_name: "A"})
        same = _asset(**{field_name: "A"})
        other = _asset(**{field_name: "B"})
        fake = _FakeImmich(assets=[previous, same, other], distinct_locations={field_name: ["A", "B", "C", "D"]})

        for _ in range(30):
            question = question_type.generate(_wrapped(fake), frozenset({previous.id}))
            _assert_well_formed(question, "B")


class TestReportedPeopleAcrossPools:
    """Reported people are excluded from get_persons by the reports wrapper. These pin which types
    keep them out of *every* alternative, not just the subject."""

    def _people(self) -> tuple[list[Person], Person]:
        people = [_person(f"P{i}", asset_count=10 * (i + 1)) for i in range(6)]
        reported = _person("Reported", asset_count=1_000)
        return [*people, reported], reported

    @pytest.mark.parametrize(
        "question_type", [MixedFaceToNameQuestion(), MixedNameToFaceQuestion(), PhotosTotalAssetsQuestion()]
    )
    def test_types_sampling_only_get_persons_never_show_a_reported_person(self, question_type) -> None:
        people, reported = self._people()
        service = _wrapped(_FakeImmich(persons=people), reported=ReportExclusions(person_ids=frozenset({reported.id})))

        for question in _run(question_type, service):
            assert question is not None
            assert reported.name not in repr(question.alternatives)

    @pytest.mark.xfail(
        strict=True,
        reason="photos_together's candidates come from get_top_co_occurring_persons, which the "
        "exclusion wrappers pass through unfiltered - a reported person can be offered, and even "
        "be the correct answer",
    )
    def test_photos_together_never_offers_a_reported_person(self) -> None:
        people, reported = self._people()
        subject = people[0]
        co_occurring = [(p.id, p.name, p.asset_count) for p in people[1:]]
        fake = _FakeImmich(persons=people, co_occurrence={subject.id: co_occurring})
        service = _wrapped(fake, reported=ReportExclusions(person_ids=frozenset({reported.id})))

        for question in _run(PhotosTogetherQuestion(), service):
            if question is not None:
                assert reported.name not in repr(question.alternatives)
