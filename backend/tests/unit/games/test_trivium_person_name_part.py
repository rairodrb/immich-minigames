"""Trivium's person_name_part question type (a name with one part blanked out). The rules about
which parts can be hidden or offered use a small in-memory ContentQueries double."""

import random
from uuid import UUID, uuid4

import pytest

from domain.person import Person
from games.trivium import MODE_MIXED, MODE_PERSONS, MODES
from games.trivium.questions.base import GeneratedQuestion
from games.trivium.questions.person_name_part import BLANK, KIND, PersonNamePartQuestion


class _FakeImmich:
    def __init__(self, *names: str) -> None:
        self.persons = [Person(id=uuid4(), name=name, birth_date=None, asset_count=0) for name in names]

    def get_persons(self, *, limit: int, exclude_ids: frozenset[UUID] = frozenset(), **_ignored) -> list[Person]:
        pool = [p for p in self.persons if p.id not in exclude_ids]
        return random.sample(pool, len(pool))[:limit]


def _ask_about_first(*names: str, times: int = 100) -> list[GeneratedQuestion | None]:
    """Questions whose subject is always the first of `names`; the others only give wrong answers."""
    immich = _FakeImmich(*names)
    exclude = frozenset(p.id for p in immich.persons[1:])
    return [PersonNamePartQuestion().generate(immich, exclude) for _ in range(times)]  # type: ignore[arg-type]


def _answers(questions: list[GeneratedQuestion | None]) -> set[str]:
    return {q.alternatives[q.correct_index] for q in questions if q is not None}


_OTHERS = ("Ana Soto", "Luis Vega", "Eva Rojas", "Tom Lagos")


def test_generates_a_well_formed_question_from_the_dev_library(immich_service):
    question = PersonNamePartQuestion().generate(immich_service, frozenset())

    assert question is not None
    assert question.question_kind == KIND
    assert question.media.person_id == question.subject_id
    assert len(set(question.alternatives)) == 4


def test_any_part_can_be_the_hidden_one_and_the_rest_stays_in_place():
    questions = _ask_about_first("Juan Pedro Pérez", *_OTHERS)

    assert _answers(questions) == {"Juan", "Pedro", "Pérez"}
    for question in questions:
        assert question is not None
        answer = question.alternatives[question.correct_index]
        assert question.params["masked_name"].replace(BLANK, answer) == "Juan Pedro Pérez"


def test_the_params_never_carry_the_answer():
    for question in _ask_about_first("Juan Pedro Pérez", *_OTHERS):
        assert question is not None
        assert question.alternatives[question.correct_index] not in repr(question.params)


def test_wrong_answers_never_match_the_name_whatever_the_case_or_accents():
    for question in _ask_about_first("Juan Pérez", "JUAN Perez", "Juan PÉREZ", "Ana Pérez", "Luis Soto", "Eva Rojas"):
        assert question is not None
        wrong = [a for i, a in enumerate(question.alternatives) if i != question.correct_index]
        assert set(wrong) <= {"Ana", "Luis", "Eva", "Soto", "Rojas"}


def test_a_surname_several_people_share_is_only_offered_once():
    for question in _ask_about_first("Juan Pérez", "Ana Soto", "Luis Soto", "Eva Soto", "Tom Soto"):
        assert question is not None
        assert len(set(question.alternatives)) == 4


def test_wrong_answers_come_from_the_same_place_in_the_name():
    for question in _ask_about_first("Juan Pérez", *_OTHERS):
        assert question is not None
        if question.alternatives[question.correct_index] == "Juan":
            assert set(question.alternatives) <= {"Juan", "Ana", "Luis", "Eva", "Tom"}
        else:
            assert set(question.alternatives) <= {"Pérez", "Soto", "Vega", "Rojas", "Lagos"}


def test_particles_initials_and_repeated_parts_are_never_hidden():
    assert _answers(_ask_about_first("Juan de la Fuente", *_OTHERS)) == {"Juan", "Fuente"}
    assert _answers(_ask_about_first("Juan J. Pérez", *_OTHERS)) == {"Juan", "Pérez"}
    assert _answers(_ask_about_first("Juan Pérez Pérez", *_OTHERS)) == {"Juan"}


def test_a_library_written_in_lowercase_still_works():
    assert _answers(_ask_about_first("juan pérez", "ana soto", "luis vega", "eva rojas")) == {"juan", "pérez"}


@pytest.mark.parametrize(
    "names", [("Juan", *_OTHERS), ("Juan Pérez", "Ana", "Luis", "Eva"), ("Juan Pérez", "Ana Soto")]
)
def test_none_without_a_second_name_part_or_enough_wrong_answers(names):
    assert set(_ask_about_first(*names, times=10)) == {None}


def test_asked_by_both_persons_and_mixed():
    for mode in (MODE_PERSONS, MODE_MIXED):
        assert any(isinstance(question_type, PersonNamePartQuestion) for question_type in MODES[mode])
