"""Which open-report reasons exclude a candidate from Guessr's live sampling, per mode - see
games/registry.py for how this assembles with every other game's, and
services/reports_service.py for the wrapper that actually applies it."""

from games.guessr.game import MODE_DATEGUESSR, MODE_FULLGUESSR, MODE_GEOGUESSR
from games.report_spec import ReportReason

REPORT_EXCLUSIONS: dict[str, frozenset[ReportReason]] = {
    # Only what each mode asks about: a bad date doesn't invalidate a location round.
    MODE_GEOGUESSR: frozenset({ReportReason.ASSET_LOCATION}),
    MODE_DATEGUESSR: frozenset({ReportReason.ASSET_DATE}),
    MODE_FULLGUESSR: frozenset({ReportReason.ASSET_LOCATION, ReportReason.ASSET_DATE}),
}
