"""Pure unit test (no DB) for Persondle's daily support. Persondle needs no content seam of its
own (games/immichdle/daily.py's docstring explains why) - PersondleGame.start() already accepts a
pre-picked `target`, which this covers directly."""

from datetime import date
from uuid import uuid4

import pytest

from domain.person import Person
from games.errors import NotEnoughContentError
from games.immichdle import PersondleGame, PersonSnapshot
from games.immichdle.persondle import build_spec
from services.excluding_content_queries import Exclusions, with_exclusions


class _NoSimilarity:
    """SimilarityQueries double for tests that never reach a similarity clue."""

    def face_similarity(self, person_a_id, person_b_id):
        return None

    def album_similarity(self, album_a_id, album_b_id):
        return None


_NO_SIMILARITY = _NoSimilarity()


class TestPersondleGameWithTarget:
    def test_uses_the_given_target_without_sampling(self):
        target = PersonSnapshot(
            id=uuid4(), name="Target Person", asset_count=10, birth_date=None, first_asset_date=None
        )

        game = PersondleGame.start(ml_service=_NO_SIMILARITY, id=uuid4(), immich_service=None, target=target)  # type: ignore[arg-type]

        assert game.target == target
        assert len(game.rounds) == 1


def _fake_person(*, birth_date: date | None = None) -> Person:
    return Person(id=uuid4(), name="Someone", birth_date=birth_date, asset_count=1)


class _FakeImmichService:
    """Minimal ContentQueries stand-in - build_spec() only needs get_persons/
    get_person_first_asset_date, not the DB-backed fixture the rest of this game's tests use."""

    def __init__(self, get_persons_impl) -> None:
        self._get_persons_impl = get_persons_impl
        self.calls: list[dict] = []

    def get_persons(self, **kwargs):
        self.calls.append(kwargs)
        return self._get_persons_impl(kwargs)

    def get_person_first_asset_date(self, person_id):
        return None


class TestBuildSpecRequireBirthDate:
    def test_filters_only_the_target_selection_call(self):
        target_with_birthdate = _fake_person(birth_date=date(1990, 1, 1))

        def get_persons_impl(kwargs):
            if kwargs.get("with_birthdate"):
                return [target_with_birthdate]
            return [_fake_person(), _fake_person()]

        service = _FakeImmichService(get_persons_impl)

        spec = build_spec(service, {"require_birth_date": 1})

        assert spec["target"]["id"] == str(target_with_birthdate.id)
        assert service.calls[0]["with_birthdate"] is True
        assert service.calls[1].get("with_birthdate") is None

    def test_off_by_default_does_not_filter(self):
        service = _FakeImmichService(lambda kwargs: [_fake_person(), _fake_person()][: kwargs["limit"]])

        build_spec(service, {})

        assert service.calls[0].get("with_birthdate") is None

    def test_no_person_with_a_birth_date_raises_a_specific_error(self):
        service = _FakeImmichService(lambda kwargs: [])

        with pytest.raises(NotEnoughContentError, match="require_birth_date is enabled"):
            build_spec(service, {"require_birth_date": 1})


class _FilteringImmichService:
    """Honors exclude_ids/limit/with_birthdate like the real get_persons, so the reports wrapper
    around it behaves as it does in production."""

    def __init__(self, persons: list[Person]) -> None:
        self._persons = persons

    def get_persons(self, *, exclude_ids=frozenset(), limit=1, with_birthdate=None, **kwargs):
        pool = [p for p in self._persons if p.id not in exclude_ids]
        if with_birthdate:
            pool = [p for p in pool if p.birth_date is not None]
        return pool[:limit]

    def get_person_first_asset_date(self, person_id):
        return None


class TestAlternativeCheckUnderReportExclusion:
    """Only one unreported named person left, plenty of reported ones: the reports wrapper only
    retries unfiltered on an *empty* result, so a "limit=2 came back with fewer than 2" check
    wrongly concluded there weren't enough people. Reported people are still guessable, so they do
    count as alternatives."""

    def _service(self, *, birth_date: date | None = None):
        unreported = _fake_person(birth_date=birth_date)
        reported = [_fake_person(), _fake_person(), _fake_person()]
        wrapped = with_exclusions(
            _FilteringImmichService([unreported, *reported]),  # type: ignore[arg-type]
            soft=Exclusions(person_ids=frozenset(p.id for p in reported)),
        )
        return wrapped, unreported

    def test_a_live_game_starts(self):
        service, unreported = self._service()
        game = PersondleGame.start(ml_service=_NO_SIMILARITY, id=uuid4(), immich_service=service)  # type: ignore[arg-type]
        assert game.target.id == unreported.id

    def test_a_live_game_with_require_birth_date_starts(self):
        service, unreported = self._service(birth_date=date(1990, 1, 1))
        game = PersondleGame.start(
            ml_service=_NO_SIMILARITY,
            id=uuid4(),
            immich_service=service,
            settings={"require_birth_date": 1},  # type: ignore[arg-type]
        )
        assert game.target.id == unreported.id

    def test_the_daily_spec_builds(self):
        service, unreported = self._service()
        assert build_spec(service, {})["target"]["id"] == str(unreported.id)

    def test_a_single_named_person_still_refuses_to_start(self):
        wrapped = with_exclusions(_FilteringImmichService([_fake_person()]))  # type: ignore[arg-type]
        with pytest.raises(NotEnoughContentError):
            PersondleGame.start(ml_service=_NO_SIMILARITY, id=uuid4(), immich_service=wrapped)  # type: ignore[arg-type]
        with pytest.raises(NotEnoughContentError):
            build_spec(wrapped, {})
