"""
Immich-ML data access - reads face-embedding data Immich-ML already computed and stored in
Immich's own Postgres (`face_search.embedding`, `vector(512)`, pgvector cosine ops) rather than
calling Immich-ML live - see docs/ARCHITECTURE/IMMICH.md's "face_search" section for why
(immich-machine-learning isn't reachable from the host in the dev stack).

People and albums share one cache/recompute implementation, parameterized by an `_EmbeddingKind`
(which cache table and columns, which Immich queries).
"""

import logging
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

import numpy as np
import sqlalchemy as sa
from sqlalchemy import TextClause, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.engine import Connection, Engine, Row

from observability.perf import timed
from persistence.base import get_app_engine
from persistence.immich_db import get_immich_engine
from persistence.immich_tables import album, album_asset, asset_face
from persistence.ml_cache import AlbumEmbeddingCacheModel, PersonFaceEmbeddingCacheModel
from services.immich.resolved_person import resolved_person

# `now()` as seen by Immich's own database - the watermark taken before any vector is read for a
# (re)computation (see persistence/ml_cache.py's module docstring for why it has to come from this
# specific connection, not the app's own database or Python's local clock).
_NOW_QUERY = text("SELECT now()")

# Every query below takes its entity's id as `:id`; the intact/new ones also take `:watermark`.

# Visible, non-deleted faces are the same eligibility filter used everywhere else a person's faces
# are counted/read (see services/immich/_predicates.py's visible_face).
_PERSON_FACE_COUNT_QUERY = text("""
    SELECT count(*) FROM asset_face
    WHERE "personGroupId" = :id AND "deletedAt" IS NULL AND "isVisible"
""")

# Same filter as _PERSON_FACE_COUNT_QUERY, restricted to faces that already existed (by updatedAt)
# at the given watermark - "still part of whatever the cached average was last computed from".
_PERSON_INTACT_COUNT_QUERY = text("""
    SELECT count(*) FROM asset_face
    WHERE "personGroupId" = :id AND "deletedAt" IS NULL AND "isVisible" AND "updatedAt" <= :watermark
""")

# Element-wise average over every visible face's embedding for this person (pgvector's own
# `avg(vector)` aggregate, added in pgvector 0.5+) - a more robust representative embedding than a
# single profile photo, without going back to the O(n*m) cost of comparing every face pair between
# two people (see PersonFaceEmbeddingCacheModel's module docstring). Cast to ::text explicitly so
# the driver hands back a deterministic "[v1,v2,...]" string regardless of whether a pgvector
# adapter is registered on this connection - matches pgvector's own input format, parsed back by
# hand in _parse_vector_text rather than pulling in the `pgvector` package for one read. Also
# returns the row count actually averaged over - the join can come up short of the visible-face
# count above when Immich-ML hasn't embedded every face yet, and that count is what has to be
# stored as `embedding_count`, not the (possibly larger) fingerprint.
_PERSON_AVG_EMBEDDING_QUERY = text("""
    SELECT avg(fs.embedding)::text AS avg_embedding, count(*) AS embedding_count
    FROM asset_face af
    JOIN face_search fs ON fs."faceId" = af.id
    WHERE af."personGroupId" = :id AND af."deletedAt" IS NULL AND af."isVisible"
""")

# Same join as _PERSON_AVG_EMBEDDING_QUERY, restricted to faces added since the given watermark -
# the "new" side of the incremental weighted-average update (see MLService._try_incremental_update).
_PERSON_NEW_AVG_EMBEDDING_QUERY = text("""
    SELECT avg(fs.embedding)::text AS avg_embedding, count(*) AS new_count
    FROM asset_face af
    JOIN face_search fs ON fs."faceId" = af.id
    WHERE af."personGroupId" = :id AND af."deletedAt" IS NULL AND af."isVisible" AND af."updatedAt" > :watermark
""")

# Raw album_asset row count - a cheap staleness fingerprint for the album embedding cache, same
# "cheap not exact" spirit as _PERSON_FACE_COUNT_QUERY (not the eligibility-filtered count
# get_albums' asset_count column computes - this only needs to notice "something changed", not be
# exact).
_ALBUM_ASSET_COUNT_QUERY = text("""SELECT count(*) FROM album_asset WHERE "albumId" = :id""")

# Same filter as _ALBUM_ASSET_COUNT_QUERY (deliberately not eligibility-filtered - see that query's
# own comment), restricted to album_asset rows that already existed (by updatedAt) at the given
# watermark.
_ALBUM_INTACT_COUNT_QUERY = text("""
    SELECT count(*) FROM album_asset WHERE "albumId" = :id AND "updatedAt" <= :watermark
""")

# Element-wise average over every eligible asset's CLIP embedding (Immich's `smart_search` table -
# semantic/text-search embeddings, distinct from `face_search`) for this album - powers Albumdle's
# similarity clue. Joins through `asset` and applies the standard eligibility filter
# because `album_asset` rows outlive Immich's soft-delete (deletedAt/status live on `asset`, not
# `album_asset`) - see docs/ARCHITECTURE/IMMICH.md's "standard eligibility filter". `smart_search`
# isn't declared as a Core Table() for the same reason `face_search` isn't (see
# persistence/immich_tables.py's docstring) - only raw SQL ever touches its pgvector column. Also
# returns the row count actually averaged over, same reasoning as _PERSON_AVG_EMBEDDING_QUERY's own
# count - this one can come up short of asset_count for two independent reasons (ineligible assets
# *and* missing smart_search rows), not just one.
_ALBUM_AVG_EMBEDDING_QUERY = text("""
    SELECT avg(ss.embedding)::text AS avg_embedding, count(*) AS embedding_count
    FROM album_asset aa
    JOIN asset a ON a.id = aa."assetId"
        AND a.status = 'active' AND a.visibility = 'timeline' AND a."deletedAt" IS NULL
    JOIN smart_search ss ON ss."assetId" = aa."assetId"
    WHERE aa."albumId" = :id
""")

# Same join as _ALBUM_AVG_EMBEDDING_QUERY, restricted to album_asset rows added since the given
# watermark - the "new" side of the incremental weighted-average update.
_ALBUM_NEW_AVG_EMBEDDING_QUERY = text("""
    SELECT avg(ss.embedding)::text AS avg_embedding, count(*) AS new_count
    FROM album_asset aa
    JOIN asset a ON a.id = aa."assetId"
        AND a.status = 'active' AND a.visibility = 'timeline' AND a."deletedAt" IS NULL
    JOIN smart_search ss ON ss."assetId" = aa."assetId"
    WHERE aa."albumId" = :id AND aa."updatedAt" > :watermark
""")


@dataclass(frozen=True)
class _EmbeddingKind:
    """What differs between a person's and an album's cached embedding."""

    entity: str  # "person" / "album" - for logs and the stale-ids cache key
    cache_table: sa.Table
    id_column: str  # the cache table's primary key
    count_column: str  # the cache table's freshness fingerprint (also the log field name)
    count_query: TextClause  # the fingerprint as Immich has it now
    intact_count_query: TextClause  # how much of it already existed at a watermark
    avg_query: TextClause  # (avg_embedding, embedding_count) over every vector
    new_avg_query: TextClause  # (avg_embedding, new_count) over vectors added since a watermark


_PERSON = _EmbeddingKind(
    entity="person",
    cache_table=PersonFaceEmbeddingCacheModel.__table__,
    id_column="person_id",
    count_column="face_count",
    count_query=_PERSON_FACE_COUNT_QUERY,
    intact_count_query=_PERSON_INTACT_COUNT_QUERY,
    avg_query=_PERSON_AVG_EMBEDDING_QUERY,
    new_avg_query=_PERSON_NEW_AVG_EMBEDDING_QUERY,
)
_ALBUM = _EmbeddingKind(
    entity="album",
    cache_table=AlbumEmbeddingCacheModel.__table__,
    id_column="album_id",
    count_column="asset_count",
    count_query=_ALBUM_ASSET_COUNT_QUERY,
    intact_count_query=_ALBUM_INTACT_COUNT_QUERY,
    avg_query=_ALBUM_AVG_EMBEDDING_QUERY,
    new_avg_query=_ALBUM_NEW_AVG_EMBEDDING_QUERY,
)


def _parse_vector_text(value: str) -> list[float]:
    """Parses pgvector's own `[v1,v2,...]` text output format - see _PERSON_AVG_EMBEDDING_QUERY."""
    return [float(v) for v in value.strip()[1:-1].split(",")]


def _cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))


def merge_weighted_average(
    old_embedding: list[float], old_count: int, new_embedding: list[float], new_count: int
) -> list[float]:
    """Element-wise weighted average of two already-averaged vectors, weighted by how many raw
    vectors each was itself averaged from. Mathematically exact, not an approximation: the mean of
    a union of two disjoint sets equals the count-weighted mean of the two sets' own means - so
    folding newly added faces/assets into a cached average this way gives the identical result a
    full recompute over the union would. Pure/no I/O on purpose, so the arithmetic itself is
    testable against synthetic vectors without a database.

    Repeated merging accumulates ordinary float rounding error over many generations - negligible
    next to the similarity clues' comparison thresholds, and "reprocess all" (compute_person_
    embedding/compute_album_embedding with force=True) resets it to zero by recomputing from
    scratch, which is one of the reasons that path exists."""
    old = np.asarray(old_embedding, dtype=np.float64)
    new = np.asarray(new_embedding, dtype=np.float64)
    total = old_count + new_count
    return ((old * old_count + new * new_count) / total).tolist()


@dataclass(frozen=True)
class StaleIds:
    """Result of a whole-universe staleness diff (see stale_person_ids/stale_album_ids). `ids` is
    the subset that actually needs (re)computing - what a "process missing" run should touch.
    `all_ids` is every id in the universe regardless of staleness - what a "reprocess all" run
    needs instead, since a merge/split can leave a cached embedding wrong without ever changing
    the fingerprint (see the freshness check's own cheap-not-exact tradeoff). `total` (`=
    len(all_ids)`) is the denominator for the admin panel's coverage counter - it has to be the
    eligible-only denominator, not every person/album, or coverage would never read 100%."""

    ids: frozenset[UUID]
    all_ids: frozenset[UUID]
    total: int


# How long stale_person_ids/stale_album_ids' results are reused before recomputing - the admin
# panel polls GET /admin/workers/embeddings roughly every second while a job is running (see
# api/admin_workers_api.py), and each of those two queries is a full GROUP BY over the largest
# tables in Immich's database. Coverage doesn't need to track a running job that closely: the
# job's own in-memory processed/total counters (EmbeddingJobState) already give a live progress
# bar, so this only has to be fresh enough that the coverage counter itself doesn't look frozen.
_STALE_IDS_CACHE_TTL_SECONDS = 20.0


@dataclass(frozen=True)
class _CachedStaleIds:
    result: StaleIds
    computed_at: float  # time.monotonic(), so a wall-clock adjustment can't extend/shrink the TTL


class MLService:
    def __init__(self, engine: Engine | None = None, app_engine: Engine | None = None) -> None:
        self._engine = engine or get_immich_engine()
        # This app's own database (not Immich's, which is read-only for this app's DB role) - see
        # persistence/ml_cache.py for why the embedding cache has to live here.
        self._app_engine = app_engine or get_app_engine()
        # See _STALE_IDS_CACHE_TTL_SECONDS. Keyed by ("person", eligible_only) / ("album", False) -
        # a plain dict behind a lock, not functools.lru_cache, since it needs a TTL and an explicit
        # invalidate() a job can call, neither of which lru_cache supports. This service is a
        # process-wide singleton (api/deps.py's get_ml_service, @lru_cache(maxsize=1)) reached from
        # every request's threadpool thread at once, so the lock is real, not defensive.
        self._stale_cache: dict[tuple[str, bool], _CachedStaleIds] = {}
        self._stale_cache_lock = threading.Lock()

    # -- public API ------------------------------------------------------------------------------

    def compute_person_embedding(self, person_id: UUID, *, force: bool = False) -> np.ndarray | None:
        """This person's representative face embedding - the element-wise average across their
        currently visible, non-deleted faces. Entry point for the admin embedding worker too; see
        _get_embedding for the cache/recompute contract."""
        return self._get_embedding(_PERSON, person_id, force=force)

    def compute_album_embedding(self, album_id: UUID, *, force: bool = False) -> np.ndarray | None:
        """This album's representative CLIP embedding - the element-wise average across its
        currently eligible assets' `smart_search` embeddings. See _get_embedding."""
        return self._get_embedding(_ALBUM, album_id, force=force)

    def face_similarity(self, person_a_id: UUID, person_b_id: UUID) -> float | None:
        """Face-similarity (cosine, mathematically -1..1 though unrelated faces usually land near
        0 - slightly negative is normal, not a bug, see docs/ARCHITECTURE/IMMICH.md's face_search
        section) between two people's representative face embeddings - None if either currently
        has no visible faces. Powers Immichdle's MLSimilarity clue."""
        return self._similarity(_PERSON, person_a_id, person_b_id)

    def album_similarity(self, album_a_id: UUID, album_b_id: UUID) -> float | None:
        """Cosine similarity between two albums' averaged CLIP embeddings - None if either
        currently has no eligible assets with a smart_search embedding. Powers Albumdle's
        similarity clue."""
        return self._similarity(_ALBUM, album_a_id, album_b_id)

    def stale_person_ids(self, *, eligible_only: bool = True) -> StaleIds:
        """Which people need their embedding (re)computed - see _STALE_IDS_CACHE_TTL_SECONDS for
        why this is a cached read, not a live query on every call."""
        return self._cached_stale(("person", eligible_only), lambda: self._compute_stale_person_ids(eligible_only))

    def stale_album_ids(self) -> StaleIds:
        """Which albums need their embedding (re)computed - see stale_person_ids."""
        return self._cached_stale(("album", False), self._compute_stale_album_ids)

    def invalidate_stale_cache(self) -> None:
        """Called by EmbeddingJobRunner when a job finishes, so the admin panel's very next poll
        reflects the just-updated coverage instead of waiting out the TTL above."""
        with self._stale_cache_lock:
            self._stale_cache.clear()

    # -- cached embedding ------------------------------------------------------------------------

    def _similarity(self, kind: _EmbeddingKind, a_id: UUID, b_id: UUID) -> float | None:
        if a_id == b_id:
            return 1.0
        embedding_a = self._get_embedding(kind, a_id)
        embedding_b = self._get_embedding(kind, b_id)
        if embedding_a is None or embedding_b is None:
            return None
        return _cosine_similarity(embedding_a, embedding_b)

    def _get_embedding(self, kind: _EmbeddingKind, entity_id: UUID, *, force: bool = False) -> np.ndarray | None:
        """Served from the kind's cache table while its fingerprint (visible-face count /
        album_asset row count) still matches Immich's (see persistence/ml_cache.py), recomputed
        and cached otherwise - incrementally when the cached average can be extended, in full
        otherwise. None when there's nothing to average (no faces/assets at all, or none with an
        embedding yet - Immich-ML hasn't processed them), and any cached row is then deleted rather
        than left behind. `force=True` skips the freshness check *and* the incremental path and
        always does a full recompute - the admin "reprocess all" path, and the only way to fix a
        merge/split that left the count unchanged (see StaleIds)."""
        # One Immich connection for every Immich query below (fingerprint, watermark, vectors)
        # instead of a checkout - and a pre-ping - per query. This app's own cache table keeps
        # its own short checkouts, so none is held while the pgvector average runs.
        with self._engine.connect() as conn:
            current_count = conn.execute(kind.count_query, {"id": str(entity_id)}).scalar_one()

            if current_count == 0:
                self._clear_cache(kind, entity_id)
                return None

            cached = None if force else self._read_cache_row(kind, entity_id)
            if cached is not None and cached.fingerprint == current_count:
                return np.array(cached.embedding, dtype=np.float32)

            # Taken now, before reading any vector below, regardless of which path this ends up
            # taking - see persistence/ml_cache.py's docstring for why the ordering matters.
            watermark = self._watermark(conn)
            incremental = None if cached is None else self._try_incremental_update(conn, kind, entity_id, cached)
            mode = "incremental" if incremental is not None else "full"

            # INFO, not DEBUG: a recompute (cache miss or stale, or a forced reprocess) is rare and
            # intrinsically interesting on a live instance - a hit is the common case and stays
            # unlogged. `mode` distinguishes the incremental fast path from a full recompute, so it's
            # visible from the logs alone whether the guard is actually paying off in practice.
            with timed(
                "ml.recompute_embedding",
                level=logging.INFO,
                entity=kind.entity,
                id=str(entity_id),
                mode=mode,
                **{kind.count_column: current_count},
            ):
                if incremental is not None:
                    embedding, embedding_count = incremental
                else:
                    result = self._compute_full(conn, kind, entity_id)
                    if result is None:
                        # Nothing embedded yet (see the docstring) - behaves like the "no
                        # faces/assets at all" case above rather than caching a garbage vector.
                        self._clear_cache(kind, entity_id)
                        return None
                    embedding, embedding_count = result
                self._save(kind, entity_id, embedding, current_count, embedding_count, watermark)

            return np.array(embedding, dtype=np.float32)

    @staticmethod
    def _watermark(conn: Connection) -> datetime:
        # now() is the start of the *transaction*, and `conn` is shared with the fingerprint query
        # that already opened one - ending it first keeps this the instant it's taken, as the
        # cache's ordering guarantee needs (persistence/ml_cache.py). Read-only, nothing to lose.
        conn.rollback()
        return conn.execute(_NOW_QUERY).scalar_one()

    @staticmethod
    def _compute_full(conn: Connection, kind: _EmbeddingKind, entity_id: UUID) -> tuple[list[float], int] | None:
        """The actual pgvector average - the expensive part the cache exists to avoid paying on
        every guess - plus how many vectors it was averaged over. None when there's none."""
        row = conn.execute(kind.avg_query, {"id": str(entity_id)}).one()
        if row.avg_embedding is None:
            return None
        return _parse_vector_text(row.avg_embedding), row.embedding_count

    @staticmethod
    def _try_incremental_update(
        conn: Connection, kind: _EmbeddingKind, entity_id: UUID, cached: Row
    ) -> tuple[list[float], int] | None:
        """Folds vectors added since `cached`'s own watermark into its average instead of
        recomputing from scratch - mathematically exact when it applies (see
        merge_weighted_average). None whenever the guard doesn't pass: the cached row predates
        embedding_count (unknown), or the set it was computed from isn't provably a pure subset of
        the current one - something was removed or edited, not just added (see
        persistence/ml_cache.py's docstring for why an edit falls out of "intact" the same way a
        removal does). The caller then does a full recompute, always correct, just not free.

        Albums: doesn't notice an asset that became ineligible (archived/deleted) without touching
        album_asset - neither this nor the plain fingerprint detects that, same accepted
        imprecision either way (see AlbumEmbeddingCacheModel's docstring); "reprocess all" is the
        only fix for it."""
        if cached.embedding_count is None:
            return None
        params = {"id": str(entity_id), "watermark": cached.computed_at}
        intact_count = conn.execute(kind.intact_count_query, params).scalar_one()
        if intact_count != cached.embedding_count:
            return None

        new = conn.execute(kind.new_avg_query, params).one()
        if new.avg_embedding is None:
            # Something was added/edited (updatedAt > watermark), but none of it has an embedding
            # yet - the cached average is still exactly right as-is, just needs its fingerprint
            # refreshed (by the caller) so this check doesn't repeat every request.
            return list(cached.embedding), cached.embedding_count

        new_embedding = _parse_vector_text(new.avg_embedding)
        merged = merge_weighted_average(list(cached.embedding), cached.embedding_count, new_embedding, new.new_count)
        return merged, cached.embedding_count + new.new_count

    def _read_cache_row(self, kind: _EmbeddingKind, entity_id: UUID) -> Row | None:
        table = kind.cache_table
        with self._app_engine.connect() as conn:
            return conn.execute(
                sa.select(
                    table.c.embedding,
                    table.c[kind.count_column].label("fingerprint"),
                    table.c.embedding_count,
                    table.c.computed_at,
                ).where(table.c[kind.id_column] == entity_id)
            ).first()

    def _save(
        self,
        kind: _EmbeddingKind,
        entity_id: UUID,
        embedding: list[float],
        count: int,
        embedding_count: int,
        computed_at: datetime,
    ) -> None:
        table = kind.cache_table
        with self._app_engine.begin() as conn:
            upsert = pg_insert(table).values(
                {
                    kind.id_column: entity_id,
                    "embedding": embedding,
                    kind.count_column: count,
                    "embedding_count": embedding_count,
                    "computed_at": computed_at,
                }
            )
            upsert = upsert.on_conflict_do_update(
                index_elements=[table.c[kind.id_column]],
                set_={
                    column: upsert.excluded[column]
                    for column in ("embedding", kind.count_column, "embedding_count", "computed_at")
                },
            )
            conn.execute(upsert)

    def _clear_cache(self, kind: _EmbeddingKind, entity_id: UUID) -> None:
        table = kind.cache_table
        with self._app_engine.begin() as conn:
            conn.execute(sa.delete(table).where(table.c[kind.id_column] == entity_id))

    # -- staleness diff --------------------------------------------------------------------------

    def _cached_stale(self, key: tuple[str, bool], compute: Callable[[], StaleIds]) -> StaleIds:
        now = time.monotonic()
        with self._stale_cache_lock:
            cached = self._stale_cache.get(key)
            if cached is not None and now - cached.computed_at < _STALE_IDS_CACHE_TTL_SECONDS:
                return cached.result
        result = compute()
        with self._stale_cache_lock:
            self._stale_cache[key] = _CachedStaleIds(result=result, computed_at=now)
        return result

    def _compute_stale_person_ids(self, eligible_only: bool) -> StaleIds:
        """`eligible_only` restricts the universe to the people a game can actually target/guess
        (named, not hidden, with a thumbnail - the same filter get_persons(named_only=True)
        applies) - the admin panel's default; the "include unnamed/hidden" checkbox passes False
        for the full person universe."""
        # One row per person_group (see services/immich/resolved_person.py) - `person` itself can
        # hold several rows per group once people are shared between Immich users, which would
        # multiply each person's face count by its row count here.
        rp = resolved_person
        stmt = (
            sa.select(rp.c.id, sa.func.count(sa.func.distinct(asset_face.c.id)).label("fingerprint"))
            .select_from(
                rp.outerjoin(
                    asset_face,
                    (asset_face.c.personGroupId == rp.c.id)
                    & asset_face.c.deletedAt.is_(None)
                    & asset_face.c.isVisible.is_(True),
                )
            )
            .group_by(rp.c.id)
        )
        if eligible_only:
            stmt = stmt.where(rp.c.isHidden.is_(False), rp.c.hasThumbnail.is_(True), rp.c.name != "")
        return self._diff_stale(_PERSON, stmt)

    def _compute_stale_album_ids(self) -> StaleIds:
        """No eligible_only: unlike persons, every non-deleted album is in scope, there's no
        "unnamed/hidden" carve-out for albums. Albums with zero `album_asset` rows are included in
        `total` (as 0) - they're legitimately part of the universe, just never stale since there's
        nothing to compute."""
        stmt = (
            sa.select(album.c.id, sa.func.count(album_asset.c.assetId).label("fingerprint"))
            .select_from(album.outerjoin(album_asset, album_asset.c.albumId == album.c.id))
            .where(album.c.deletedAt.is_(None))
            .group_by(album.c.id)
        )
        return self._diff_stale(_ALBUM, stmt)

    def _diff_stale(self, kind: _EmbeddingKind, current_stmt: sa.Select) -> StaleIds:
        """One query for every entity's current fingerprint (`current_stmt`, yielding (id,
        fingerprint) rows), one for every cached row, diffed in Python - no N+1 Immich round-trip."""
        with self._engine.connect() as conn:
            current_counts = {row.id: row.fingerprint for row in conn.execute(current_stmt)}

        table = kind.cache_table
        with self._app_engine.connect() as conn:
            cached_counts = {
                row[0]: row[1] for row in conn.execute(sa.select(table.c[kind.id_column], table.c[kind.count_column]))
            }

        stale = frozenset(
            entity_id for entity_id, count in current_counts.items() if cached_counts.get(entity_id) != count
        )
        return StaleIds(ids=stale, all_ids=frozenset(current_counts), total=len(current_counts))
