"""Which open-report reasons exclude a candidate from Timeline's live sampling, per mode - see
games/registry.py for how this assembles with every other game's, and
services/reports_service.py for the wrapper that actually applies it."""

from games.report_spec import ReportReason
from games.timeline.game import MODE_PERSONS, MODE_PICTURES

REPORT_EXCLUSIONS: dict[str, frozenset[ReportReason]] = {
    MODE_PICTURES: frozenset({ReportReason.ASSET_DATE}),
    # A person's card shows their name and face, and its date is the answer.
    MODE_PERSONS: frozenset(
        {
            ReportReason.PERSON_NAME_FACE_MISMATCH,
            ReportReason.PERSON_NAME_SPELLING,
            ReportReason.PERSON_BIRTH_DATE,
        }
    ),
}
