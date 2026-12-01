"""Postgres queries over Immich's `person`/`asset_face` tables."""

from datetime import date
from uuid import UUID

from sqlalchemy import ColumnElement, Date, Select, and_, cast, func, select
from sqlalchemy.engine import Engine

from domain.person import Person
from persistence.immich_tables import asset, asset_face

from ._eligibility import ASSET_ELIGIBLE
from ._resolved_person import resolved_person
from ._rows import row_to_person
from ._text import word_prefix_conditions

# A person's countable faces: visible, non-deleted face tags on an *eligible* asset (see
# _eligibility.py) - the asset join and its predicate live inside the outer join's right side, so
# a person whose only photos are trashed/archived still comes back (with 0) rather than vanishing.
_eligible_face = asset_face.join(asset, (asset.c.id == asset_face.c.assetId) & ASSET_ELIGIBLE)
_face_visible = (asset_face.c.deletedAt.is_(None), asset_face.c.isVisible.is_(True))

# Local calendar day of an asset - same expression get_assets uses (see that function's
# localDate comment).
_local_date = cast(func.timezone("UTC", asset.c.localDateTime), Date)

# Every person this app can show at all: not hidden by its Immich owner, and with a face crop.
_SHOWABLE = (resolved_person.c.isHidden.is_(False), resolved_person.c.hasThumbnail.is_(True))
_NAMED = resolved_person.c.name != ""


def _asset_count_of(person_id: ColumnElement[UUID]) -> ColumnElement[int]:
    """One person's countable-photo count, as a correlated subquery - for queries that pick their
    rows first (filters, ORDER BY, LIMIT) and only then count photos for the handful of rows they
    return. Served by Immich's partial (personGroupId, assetId) index on visible, non-deleted faces;
    aggregating every face in the library up front instead is what made a `limit=1` lookup cost as
    much as listing everyone."""
    return (
        select(func.count(func.distinct(asset_face.c.assetId)))
        .select_from(_eligible_face)
        .where(asset_face.c.personGroupId == person_id, *_face_visible)
        .scalar_subquery()
    )


def _with_asset_count(page: Select, *, order_by_name: bool) -> Select:
    """Wraps an already-filtered/limited (id, name, birthDate) select of resolved_person and adds
    each returned row's asset_count. The inner ORDER BY decides *which* rows make the page; an
    outer one is re-applied for name order since a subquery's ordering isn't guaranteed to survive
    (a random page has no order to keep)."""
    sub = page.subquery("page")
    stmt = select(sub.c.id, sub.c.name, sub.c.birthDate, _asset_count_of(sub.c.id).label("asset_count"))
    return stmt.order_by(sub.c.name) if order_by_name else stmt


def get_persons(
    engine: Engine,
    *,
    named_only: bool = True,
    with_birthdate: bool | None = None,
    min_asset_count: int | None = None,
    name_query: str | None = None,
    ids: frozenset[UUID] | None = None,
    randomize: bool = False,
    asset_count_weight: float | None = None,
    limit: int = 1,
    exclude_ids: frozenset[UUID] = frozenset(),
) -> list[Person]:
    conditions: list[ColumnElement[bool]] = list(_SHOWABLE)
    if named_only:
        conditions.append(_NAMED)
    if with_birthdate is True:
        conditions.append(resolved_person.c.birthDate.is_not(None))
    elif with_birthdate is False:
        conditions.append(resolved_person.c.birthDate.is_(None))
    if name_query:
        conditions.append(resolved_person.c.name.ilike(f"%{name_query}%"))
    if ids is not None:
        conditions.append(resolved_person.c.id.in_(ids))
    if exclude_ids:
        conditions.append(resolved_person.c.id.notin_(exclude_ids))

    if min_asset_count is None and not asset_count_weight:
        # The common case (existence checks, plain random/named picks): nothing filters or orders
        # by the photo count, so pick the page first and count only for the rows it returns.
        page = select(resolved_person.c.id, resolved_person.c.name, resolved_person.c.birthDate).where(*conditions)
        page = page.order_by(func.random() if randomize else resolved_person.c.name).limit(limit)
        stmt = _with_asset_count(page, order_by_name=not randomize)
    else:
        # The count itself filters or weights the pick, so every candidate's count is needed up
        # front - one aggregate over the library's faces.
        asset_count_agg = func.count(func.distinct(asset_face.c.assetId))
        asset_count = asset_count_agg.label("asset_count")
        stmt = (
            select(resolved_person.c.id, resolved_person.c.name, resolved_person.c.birthDate, asset_count)
            .select_from(
                resolved_person.outerjoin(
                    _eligible_face,
                    (asset_face.c.personGroupId == resolved_person.c.id) & and_(*_face_visible),
                )
            )
            .where(*conditions)
            .group_by(resolved_person.c.id, resolved_person.c.name, resolved_person.c.birthDate)
        )
        if min_asset_count is not None:
            stmt = stmt.having(asset_count >= min_asset_count)
        if randomize and asset_count_weight:
            # Weighted random pick (Efraimidis-Spirakis: order by random()^(1/weight) desc)
            # instead of a plain ORDER BY random() - see games/immichdle/persondle.py's
            # ASSET_COUNT_WEIGHT_EXPONENT for the admin-configurable exponent this implements.
            # greatest(..., 1) avoids a division by zero for a person with 0 tagged assets.
            weight = func.pow(func.greatest(asset_count_agg, 1), asset_count_weight)
            stmt = stmt.order_by(func.pow(func.random(), 1.0 / weight).desc())
        elif randomize:
            stmt = stmt.order_by(func.random())
        else:
            stmt = stmt.order_by(resolved_person.c.name)
        stmt = stmt.limit(limit)

    with engine.connect() as conn:
        rows = conn.execute(stmt).all()

    return [row_to_person(row) for row in rows]


def get_persons_with_birthday_on(engine: Engine, month: int, day: int) -> list[Person]:
    """Every eligible named person (same isHidden/thumbnailPath/name/birthDate filters as
    get_persons' named_only+with_birthdate) whose birthDate falls on this month/day, any year -
    Web Push's daily birthday notification (services/notifications/content.py).

    29 February deliberately never matches outside a leap year - not worked around with a nearby
    date, since inventing "the 28th" would be wrong more years than it's right. Age itself
    (current_year - birth_year) is the caller's job, not this query's - it doesn't know "today"."""
    page = select(resolved_person.c.id, resolved_person.c.name, resolved_person.c.birthDate).where(
        *_SHOWABLE,
        _NAMED,
        resolved_person.c.birthDate.is_not(None),
        func.extract("month", resolved_person.c.birthDate) == month,
        func.extract("day", resolved_person.c.birthDate) == day,
    )
    with engine.connect() as conn:
        rows = conn.execute(_with_asset_count(page, order_by_name=True)).all()
    return [row_to_person(row) for row in rows]


def search_persons(engine: Engine, query: str, *, offset: int = 0, limit: int = 3) -> list[Person]:
    """Named people matching every whitespace-separated token in `query` against a *word* in the
    name - see ._text.word_prefix_conditions for the actual matching rule. Kept separate from
    get_persons - its existing name_query is a plain substring filter, and nothing else needs this
    word-prefix mode. Paginated via offset/limit (small pages, e.g. for infinite scroll UIs),
    ordered by name for a stable scroll order."""
    token_conditions = word_prefix_conditions(resolved_person.c.name, query)
    if not token_conditions:
        return []

    page = (
        select(resolved_person.c.id, resolved_person.c.name, resolved_person.c.birthDate)
        .where(*_SHOWABLE, _NAMED, *token_conditions)
        .order_by(resolved_person.c.name)
        .offset(offset)
        .limit(limit)
    )

    with engine.connect() as conn:
        rows = conn.execute(_with_asset_count(page, order_by_name=True)).all()

    return [row_to_person(row) for row in rows]


def get_person_first_asset_date(engine: Engine, person_id: UUID) -> date | None:
    """Local calendar day of this person's earliest tagged asset. Powers Immichdle's
    FirstAppearance clue. None if the person has no visible, non-deleted face tags."""
    stmt = (
        select(func.min(_local_date))
        .select_from(asset_face.join(asset, asset.c.id == asset_face.c.assetId))
        .where(asset_face.c.personGroupId == person_id, *_face_visible, ASSET_ELIGIBLE)
    )
    with engine.connect() as conn:
        return conn.execute(stmt).scalar()


def _year_range(engine: Engine, year: ColumnElement) -> tuple[int, int] | None:
    with engine.connect() as conn:
        low, high = conn.execute(select(func.min(year), func.max(year))).one()
    return None if low is None else (int(low), int(high))


def get_birth_year_range(engine: Engine) -> tuple[int, int] | None:
    """(earliest, latest) birth year among the people get_persons(named_only=True,
    with_birthdate=True) can return - one MIN/MAX instead of listing them all. None if nobody
    qualifies."""
    birth_years = (
        select(func.extract("year", resolved_person.c.birthDate).label("year"))
        .where(*_SHOWABLE, _NAMED, resolved_person.c.birthDate.is_not(None))
        .subquery()
    )
    return _year_range(engine, birth_years.c.year)


def get_first_asset_year_range(engine: Engine) -> tuple[int, int] | None:
    """(earliest, latest) year of a named person's *first* photo - get_person_first_asset_date's
    year, for every person get_persons(named_only=True) can return, in one grouped query instead of
    one per person. People with no countable photo don't contribute. None if nobody does."""
    first_dates = (
        select(func.min(_local_date).label("first_date"))
        .select_from(
            resolved_person.join(asset_face, asset_face.c.personGroupId == resolved_person.c.id).join(
                asset, asset.c.id == asset_face.c.assetId
            )
        )
        .where(*_SHOWABLE, _NAMED, *_face_visible, ASSET_ELIGIBLE)
        .group_by(resolved_person.c.id)
        .subquery()
    )
    return _year_range(engine, func.extract("year", first_dates.c.first_date))


def get_assets_together_count(engine: Engine, person_a_id: UUID, person_b_id: UUID) -> int:
    """How many distinct assets have both people face-tagged - powers Immichdle's
    AssetsTogether clue."""
    face_a = asset_face.alias("face_a")
    face_b = asset_face.alias("face_b")
    stmt = (
        select(func.count(func.distinct(face_a.c.assetId)))
        .select_from(
            face_a.join(face_b, face_a.c.assetId == face_b.c.assetId).join(asset, asset.c.id == face_a.c.assetId)
        )
        .where(
            ASSET_ELIGIBLE,
            face_a.c.personGroupId == person_a_id,
            face_a.c.deletedAt.is_(None),
            face_a.c.isVisible.is_(True),
            face_b.c.personGroupId == person_b_id,
            face_b.c.deletedAt.is_(None),
            face_b.c.isVisible.is_(True),
        )
    )
    with engine.connect() as conn:
        return conn.execute(stmt).scalar() or 0


def get_top_co_occurring_persons(
    engine: Engine, person_id: UUID, *, limit: int = 3, exclude_ids: frozenset[UUID] = frozenset()
) -> list[tuple[UUID, str, int]]:
    """Named people ranked by how many assets they share a face tag with `person_id` in, most
    co-occurrences first - (person_id, name, count) tuples. Powers Trivium's photos_together
    question type, which needs to *rank* candidates in one query rather than call
    get_assets_together_count once per candidate (N pairwise queries)."""
    face_a = asset_face.alias("face_a")
    face_b = asset_face.alias("face_b")
    count = func.count(func.distinct(face_a.c.assetId)).label("together_count")
    stmt = (
        select(face_b.c.personGroupId, resolved_person.c.name, count)
        .select_from(
            face_a.join(face_b, face_a.c.assetId == face_b.c.assetId)
            .join(asset, asset.c.id == face_a.c.assetId)
            .join(resolved_person, resolved_person.c.id == face_b.c.personGroupId)
        )
        .where(
            ASSET_ELIGIBLE,
            face_a.c.personGroupId == person_id,
            face_a.c.deletedAt.is_(None),
            face_a.c.isVisible.is_(True),
            face_b.c.deletedAt.is_(None),
            face_b.c.isVisible.is_(True),
            face_b.c.personGroupId != person_id,
            resolved_person.c.isHidden.is_(False),
            resolved_person.c.name != "",
        )
    )
    if exclude_ids:
        stmt = stmt.where(face_b.c.personGroupId.notin_(exclude_ids))
    stmt = stmt.group_by(face_b.c.personGroupId, resolved_person.c.name).order_by(count.desc()).limit(limit)

    with engine.connect() as conn:
        rows = conn.execute(stmt).all()
    return [(row.personGroupId, row.name, row.together_count) for row in rows]
