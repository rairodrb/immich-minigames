"""SQL fragments shared by assets.py/persons.py/albums.py/faces.py, so each eligibility rule is
spelled once.

`ASSET_ELIGIBLE` is the standard "this asset is real and showable" predicate (docs/ARCHITECTURE/
IMMICH.md's "standard eligibility filter"): active, on the timeline (not archived/hidden/locked), not
in the trash. Every query that samples assets *or counts them* applies it - `asset_face` and
`album_asset` rows outlive Immich's soft-delete (deletedAt/status are set on `asset`, the rows
aren't removed until the trash is emptied), so a count over those tables alone would include photos
the player can't see in Immich."""

from sqlalchemy import ColumnElement, Date, FromClause, Join, cast, func

from persistence.immich_tables import asset, asset_face

from .resolved_person import resolved_person

ASSET_ELIGIBLE = (asset.c.status == "active") & (asset.c.visibility == "timeline") & asset.c.deletedAt.is_(None)

# True local calendar day of the shot, independent of the session's timezone: localDateTime is a
# timestamptz whose UTC rendering is the local wall time, so casting to date at UTC recovers the
# local day (see immich_tables.py / domain/asset.py).
LOCAL_DATE = cast(func.timezone("UTC", asset.c.localDateTime), Date)

# A person row is named when its name isn't empty; showable when not hidden by its Immich owner and
# it has a face crop to display.
PERSON_NAMED = resolved_person.c.name != ""
PERSON_NOT_HIDDEN = resolved_person.c.isHidden.is_(False)
PERSON_SHOWABLE = PERSON_NOT_HIDDEN & resolved_person.c.hasThumbnail.is_(True)


def visible_face(face: FromClause = asset_face) -> ColumnElement[bool]:
    """A face tag Immich still shows: visible and not deleted. Takes the table so self-joins over
    aliases (face_a/face_b) can apply it to each side."""
    return face.c.isVisible.is_(True) & face.c.deletedAt.is_(None)


def face_with_person(face: FromClause = asset_face) -> Join:
    """A face tag joined to the person it's assigned to."""
    return face.join(resolved_person, resolved_person.c.id == face.c.personGroupId)
