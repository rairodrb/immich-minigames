"""
Metadata-reporting feature: a player flags a person/album/asset as having bad metadata; an admin
reviews the open reports and marks them resolved.

`reason`/`entity_type` are plain strings on every method's signature (not the games/report_spec.py
enums) - persistence and the read paths (list/counts/open_ids_for) don't need to know the fixed
vocabulary, only create() does, to reject a reason that doesn't belong to the given entity_type.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app_errors import InvalidInputError, NotFoundError
from games.registry import REPORT_EXCLUSIONS
from games.report_spec import REASON_ENTITY, ReportEntity, ReportReason
from observability.audit import audit
from persistence.reports import ReportModel
from services.excluding_content_queries import Exclusions, with_exclusions
from services.immich import ContentQueries, ImmichService


class ReportNotFoundError(NotFoundError):
    code = "report_not_found"


class InvalidReportReasonError(InvalidInputError):
    code = "invalid_report_reason"


class ReportsService:
    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, user_id: UUID, entity_type: str, entity_id: UUID, reasons: list[str], note: str | None) -> None:
        """One row per reason, in a single INSERT ... ON CONFLICT DO NOTHING against the partial
        unique index - reporting the same (user, entity, reason) again while it's still open is a
        silent no-op. `reasons` is assumed non-empty (the API DTO validates that; no other call
        site exists yet).

        Raises InvalidReportReasonError, before touching the DB, if any reason doesn't belong to
        entity_type (e.g. "asset_date" on a person) - all-or-nothing, not a partial insert of the
        valid ones."""
        for reason in reasons:
            if REASON_ENTITY[ReportReason(reason)] != ReportEntity(entity_type):
                raise InvalidReportReasonError(f"reason {reason!r} does not apply to entity_type {entity_type!r}")

        stmt = (
            pg_insert(ReportModel)
            .values(
                [
                    {
                        "id": uuid4(),
                        "user_id": user_id,
                        "entity_type": entity_type,
                        "entity_id": entity_id,
                        "reason": reason,
                        "note": note,
                    }
                    for reason in reasons
                ]
            )
            .on_conflict_do_nothing(
                index_elements=["user_id", "entity_type", "entity_id", "reason"],
                index_where=sa.text("NOT solved"),
            )
        )
        self._session.execute(stmt)
        self._session.commit()
        audit(
            "report_created",
            entity_type=entity_type,
            entity_id=str(entity_id),
            reasons=reasons,
            user_id=str(user_id),
        )

    def list(self, entity_type: str, solved: bool, *, offset: int = 0, limit: int = 20) -> list[ReportModel]:
        stmt = (
            sa.select(ReportModel)
            .where(ReportModel.entity_type == entity_type, ReportModel.solved == solved)
            .order_by(ReportModel.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self._session.scalars(stmt))

    def counts(self) -> dict[str, int]:
        """Open-report count per entity_type. Entity types with zero open reports are simply
        absent from the result - no zero-fill here, since the fixed set of valid entity types
        isn't this module's vocabulary to know (see the module docstring); a caller that needs
        every key present zero-fills against its own known set."""
        stmt = (
            sa.select(ReportModel.entity_type, sa.func.count())
            .where(~ReportModel.solved)
            .group_by(ReportModel.entity_type)
        )
        return dict(self._session.execute(stmt).all())

    def set_solved(self, report_id: UUID, solved: bool) -> ReportModel:
        report = self._session.get(ReportModel, report_id)
        if report is None:
            raise ReportNotFoundError(f"report {report_id} not found")
        report.solved = solved
        report.solved_at = datetime.now(UTC) if solved else None
        self._session.commit()
        audit("report_resolved", report_id=str(report_id), solved=solved)
        return report

    def open_ids_for(self, reasons: Iterable[str]) -> Exclusions:
        """Groups open reports' entity ids by entity_type, restricted to the given reasons. Empty
        `reasons` short-circuits without a query - filter_for below calls this once per
        (game_type, mode), and a mode with no reasons that apply to it is the common case it would
        otherwise pay a pointless `IN ()` query for."""
        reasons = list(reasons)
        if not reasons:
            return Exclusions()

        stmt = sa.select(ReportModel.entity_type, ReportModel.entity_id).where(
            ~ReportModel.solved, ReportModel.reason.in_(reasons)
        )
        asset_ids: set[UUID] = set()
        person_ids: set[UUID] = set()
        album_ids: set[UUID] = set()
        by_type = {"asset": asset_ids, "person": person_ids, "album": album_ids}
        for entity_type, entity_id in self._session.execute(stmt):
            by_type[entity_type].add(entity_id)
        return Exclusions(
            asset_ids=frozenset(asset_ids), person_ids=frozenset(person_ids), album_ids=frozenset(album_ids)
        )

    def filter_for(self, immich_service: ContentQueries, game_type: str, mode: str) -> ContentQueries:
        """immich_service with every entity that has an open report relevant to (game_type, mode)
        kept out of its content, as a soft exclusion (see services/excluding_content_queries.py).
        Which reasons apply to which mode is each game's own call (games/registry.py's
        REPORT_EXCLUSIONS). Returns immich_service unchanged when there's nothing to filter - the
        common case costs this one query and nothing else."""
        reasons = REPORT_EXCLUSIONS.get((game_type, mode), frozenset())
        if not reasons:
            return immich_service
        return with_exclusions(immich_service, soft=self.open_ids_for(reasons))


@dataclass(frozen=True)
class ReportContext:
    """What the report modal shows above the reason checkboxes - sparse by design: only the fields
    that apply to the entity's type are set."""

    name: str | None = None  # person or album
    birth_date: date | None = None  # person
    latitude: float | None = None  # asset
    longitude: float | None = None  # asset
    city: str | None = None  # asset
    country: str | None = None  # asset
    start_date: date | None = None  # asset's own date, or an album's earliest asset's date
    end_date: date | None = None  # album's most recent asset's date
    persons: list[str] | None = None  # asset - names of people tagged in it


def report_context(immich_service: ImmichService, entity_type: ReportEntity, entity_id: UUID) -> ReportContext | None:
    """A straight lookup by id, not validated against open reports. None when the entity no longer
    exists in Immich - reporting never depends on the entity still existing, so the modal just
    renders without a context panel instead of erroring."""
    if entity_type == ReportEntity.PERSON:
        persons = immich_service.get_persons(ids=frozenset({entity_id}), named_only=False, limit=1)
        if not persons:
            return None
        return ReportContext(name=persons[0].name, birth_date=persons[0].birth_date)

    if entity_type == ReportEntity.ALBUM:
        albums = immich_service.get_albums(ids=frozenset({entity_id}), limit=1)
        if not albums:
            return None
        return ReportContext(
            name=albums[0].name,
            start_date=immich_service.get_album_first_asset_date(entity_id),
            end_date=immich_service.get_album_last_asset_date(entity_id),
        )

    assets = immich_service.get_assets(ids=frozenset({entity_id}), limit=1)
    if not assets:
        return None
    asset = assets[0]
    return ReportContext(
        latitude=asset.latitude,
        longitude=asset.longitude,
        city=asset.city,
        country=asset.country,
        start_date=asset.local_date,
        persons=immich_service.get_named_persons_in_asset(entity_id),
    )


def entity_names(immich_service: ImmichService, entity_type: ReportEntity, entity_ids: set[UUID]) -> dict[UUID, str]:
    """A display name per reported entity for the admin list - an asset has no name of its own, so
    its file name stands in. Entities gone from Immich are simply absent."""
    if not entity_ids:
        return {}
    ids = frozenset(entity_ids)
    if entity_type == ReportEntity.PERSON:
        return {p.id: p.name for p in immich_service.get_persons(ids=ids, named_only=False, limit=len(ids))}
    if entity_type == ReportEntity.ALBUM:
        return {a.id: a.name for a in immich_service.get_albums(ids=ids, limit=len(ids))}
    return {a.id: a.original_file_name for a in immich_service.get_assets(ids=ids, limit=len(ids))}
