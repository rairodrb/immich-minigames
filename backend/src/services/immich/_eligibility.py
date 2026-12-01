"""The standard "this asset is real and showable" predicate (docs/ARCHITECTURE/IMMICH.md's
"standard eligibility filter"): active, on the timeline (not archived/hidden/locked), not in the
trash. Every query that samples assets *or counts them* applies it - `asset_face` and `album_asset`
rows outlive Immich's soft-delete (deletedAt/status are set on `asset`, the rows aren't removed
until the trash is emptied), so a count over those tables alone would include photos the player
can't see in Immich."""

from persistence.immich_tables import asset

ASSET_ELIGIBLE = (asset.c.status == "active") & (asset.c.visibility == "timeline") & asset.c.deletedAt.is_(None)
