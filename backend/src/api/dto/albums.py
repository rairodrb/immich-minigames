"""Album-search DTOs - reusable across features, not game-specific (see api.py's
/albums/search). Mirrors api/dto/persons.py exactly."""

from uuid import UUID

from pydantic import BaseModel, ConfigDict

from domain.album import Album


class AlbumSearchResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class AlbumSearchOut(BaseModel):
    results: list[AlbumSearchResultOut]

    @classmethod
    def from_albums(cls, albums: list[Album]) -> "AlbumSearchOut":
        return cls(results=[AlbumSearchResultOut.model_validate(a) for a in albums])
