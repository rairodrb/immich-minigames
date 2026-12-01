"""Person-search DTOs - reusable across features, not game-specific (see api.py's
/persons/search)."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict

from domain.person import Person


class PersonSearchResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class PersonSearchOut(BaseModel):
    results: list[PersonSearchResultOut]

    @classmethod
    def from_persons(cls, persons: list[Person]) -> "PersonSearchOut":
        return cls(results=[PersonSearchResultOut.model_validate(p) for p in persons])
