"""
Shared SQLAlchemy plumbing for this app's own persistence layer, which lives in its own Postgres
DATABASE (`DB_APP_DATABASE_NAME`, default `minigames`) - not inside Immich's, because Immich's
`pg_dump --clean --if-exists` backup would otherwise sweep it up and choke on it at restore time
(see docs/ARCHITECTURE/BACKEND.md). Immich's own database is reached through a second, read-only
engine in immich_db.py; nothing here knows about it.

Tables still sit in a `minigames` SCHEMA inside that database rather than `public` - the app owns
the whole database, so this is cosmetic, but it keeps every already-applied migration (which
hardcodes `schema=`) valid and unmodified.

Split out from games.py so other own-database modules (e.g. users.py) can declare models against
the same `Base` without a second engine.
"""

from datetime import datetime
from functools import lru_cache

from sqlalchemy import DateTime, MetaData, create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from config import get_settings

SCHEMA = "minigames"


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)
    # Every datetime column is timestamptz - an absolute instant, compared correctly against the
    # aware boundaries src/clock.py computes, and read back aware whatever the session's zone.
    # A plain `timestamp` would be interpreted in whichever zone happened to write or read it.
    type_annotation_map = {datetime: DateTime(timezone=True)}


# Fail fast with a clear error when Postgres is unreachable, instead of libpq's default of waiting
# indefinitely. Shared by both engines (this one and persistence/immich_db.py's).
DB_CONNECT_TIMEOUT_SECONDS = 10


@lru_cache(maxsize=1)
def get_app_engine() -> Engine:
    """Engine for this app's own database. The backend runs two pools, one per database - this one
    and immich_db.py's read-only one; they share credentials (a single login role) but nothing
    else. pool_pre_ping=True since Postgres restarts/idle-closed connections shouldn't surface as
    a request-time error. SQLAlchemy's default pool size (5 + 10 overflow) is enough because a
    request only holds a connection while it's actually querying: api/auth_middleware.py ends the
    session lookup's transaction right away, so a burst of thumbnail requests (each waiting on
    Immich over HTTP) doesn't pin one connection apiece.

    The session TimeZone is pinned to UTC. Every column is timestamptz (see Base below), so this
    doesn't change what's stored - it only makes values come back with a +00:00 offset whatever
    the server's own TimeZone, which keeps logs and debugging output consistent. "Today" is never
    decided by the database: see src/clock.py."""
    return create_engine(
        get_settings().app_db_url,
        pool_pre_ping=True,
        connect_args={"options": "-c timezone=UTC", "connect_timeout": DB_CONNECT_TIMEOUT_SECONDS},
    )


def get_session_factory(engine: Engine | None = None) -> sessionmaker:
    return sessionmaker(bind=engine or get_app_engine())


def init_db(engine: Engine | None = None) -> None:
    """Creates this app's tables (idempotent). The database and the `minigames` schema inside it
    are both provisioned by scripts/bootstrap_db_role.py, not here - the app's own DB role
    deliberately has no CREATE privilege at the database level, only within that schema."""
    Base.metadata.create_all(engine or get_app_engine())


def reset_db(engine: Engine | None = None) -> None:
    """Drops and recreates this app's tables. Test-only: refuses any database whose name doesn't
    end in `_test`, so a run whose config points at a real installation can't wipe it."""
    engine = engine or get_app_engine()
    if not (engine.url.database or "").endswith("_test"):
        raise RuntimeError(f"refusing to reset database '{engine.url.database}': its name doesn't end in '_test'")
    Base.metadata.drop_all(engine)
    init_db(engine)
