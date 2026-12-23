"""person_name_part question type - "which part is missing from this name", subject: a random named
person shown as a face plus their name with one part (a given name, a surname...) blanked out.
Alternatives are the missing part plus 3 parts of other people's names."""

import random
import unicodedata
from dataclasses import dataclass
from uuid import UUID

from domain.person import Person
from games.ports import ContentQueries
from games.trivium.questions.base import GeneratedQuestion, MediaSpec

KIND = "person_name_part"

# What the hidden part is replaced with.
BLANK = "____"

_CANDIDATE_POOL_LIMIT = 50


def _key(part: str) -> str:
    """What makes two parts "the same": case and accents don't, or "Perez" would be offered as a
    wrong answer next to "Pérez"."""
    decomposed = unicodedata.normalize("NFKD", part.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


@dataclass(frozen=True)
class _Part:
    text: str
    # Where in the name it sits. Distractors come from the same place first: a surname among the
    # options for a missing given name would rule itself out.
    position: str


def _hideable_parts(name: str) -> list[_Part]:
    """The parts of `name` worth asking about - none for a one-word name."""
    words = name.split()
    if len(words) < 2:
        return []
    keys = [_key(word) for word in words]
    has_capitals = any(word[0].isupper() for word in words)
    parts = []
    for index, word in enumerate(words):
        if sum(char.isalpha() for char in word) < 2:
            continue  # an initial
        if has_capitals and not word[0].isupper():
            continue  # a particle ("de", "la", "von")
        if keys.count(keys[index]) > 1:
            continue  # still readable elsewhere in the name
        position = "first" if index == 0 else "last" if index == len(words) - 1 else "middle"
        parts.append(_Part(word, position))
    return parts


def _pick_distractors(hidden: _Part, subject: Person, others: list[Person]) -> list[str] | None:
    # Nothing from the subject's own name: its other parts are in plain sight.
    taken = {_key(word) for word in subject.name.split()}
    candidates = [part for person in others for part in _hideable_parts(person.name)]
    random.shuffle(candidates)
    candidates.sort(key=lambda part: part.position != hidden.position)  # stable: still random within

    distractors: list[str] = []
    for part in candidates:
        if _key(part.text) in taken:
            continue
        taken.add(_key(part.text))
        distractors.append(part.text)
        if len(distractors) == 3:
            return distractors
    return None


class PersonNamePartQuestion:
    def generate(
        self, immich_service: ContentQueries, exclude_subject_ids: frozenset[UUID]
    ) -> GeneratedQuestion | None:
        pool = immich_service.get_persons(named_only=True, randomize=True, limit=_CANDIDATE_POOL_LIMIT)
        subjects = [p for p in pool if p.id not in exclude_subject_ids and _hideable_parts(p.name)]
        if not subjects:
            return None
        subject = random.choice(subjects)
        hidden = random.choice(_hideable_parts(subject.name))
        distractors = _pick_distractors(hidden, subject, [p for p in pool if p.id != subject.id])
        if distractors is None:
            return None

        alternatives = [hidden.text, *distractors]
        random.shuffle(alternatives)
        masked_name = " ".join(BLANK if word == hidden.text else word for word in subject.name.split())

        return GeneratedQuestion(
            question_kind=KIND,
            subject_id=subject.id,
            # Never the full name: params reach the client before the round is answered.
            params={"person_id": str(subject.id), "masked_name": masked_name},
            alternatives=alternatives,
            correct_index=alternatives.index(hidden.text),
            media=MediaSpec(kind="person_thumbnail", person_id=subject.id),
        )
