"""
Immich service: read-only queries against Immich's own Postgres database for game data, plus
thumbnail bytes via Immich's REST API for images - see docs/ARCHITECTURE/IMMICH.md's "Dos formas
de hablar con Immich" for why data queries and image serving use different paths.

Split by transport (Postgres vs. Immich's REST API over httpx) and, within Postgres, by entity -
each of assets.py/persons.py/albums.py/faces.py/images.py defines one query class, and
ImmichService is just their composition over a shared engine and settings. Callers keep depending
on one ImmichService rather than on several injected services; games depend on it only through
games/ports.py's ContentQueries.
"""

from sqlalchemy.engine import Engine

from config import Settings, get_settings
from games.ports import ContentQueries, LocationField, MediaType
from persistence.immich_db import get_immich_engine

from .albums import AlbumQueries
from .assets import AssetQueries
from .faces import FaceQueries
from .images import ImageClient
from .persons import PersonQueries

__all__ = ["ContentQueries", "ImmichService", "LocationField", "MediaType"]


class ImmichService(AssetQueries, PersonQueries, AlbumQueries, FaceQueries, ImageClient):
    def __init__(self, engine: Engine | None = None, settings: Settings | None = None) -> None:
        self._engine = engine or get_immich_engine()
        self._settings = settings or get_settings()
