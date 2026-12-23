"""Timeline's Persons mode: the cards are people, ordered by the day they were born."""

from uuid import UUID

from games.timeline.content import LiveContent
from games.timeline.round import CardSnapshot


class PersonsContent(LiveContent):
    # A library has thousands of photos but only so many people with a birth date - normally fewer
    # than a daily's chain_length.
    daily_may_run_short = True

    def _query_cards(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[CardSnapshot]:
        persons = self._immich_service.get_persons(
            named_only=True, with_birthdate=True, randomize=randomize, limit=limit, exclude_ids=exclude_ids
        )
        return [
            CardSnapshot(id=person.id, date=person.birth_date, name=person.name)
            for person in persons
            if person.birth_date is not None
        ]
