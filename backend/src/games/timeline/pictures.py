"""Timeline's Pictures mode: the cards are photos, ordered by the day they were taken."""

from uuid import UUID

from games.timeline.content import LiveContent
from games.timeline.round import CardSnapshot


class PicturesContent(LiveContent):
    def _query_cards(self, exclude_ids: frozenset[UUID], *, limit: int, randomize: bool) -> list[CardSnapshot]:
        assets = self._immich_service.get_assets(
            media_type="photo", randomize=randomize, limit=limit, exclude_ids=exclude_ids
        )
        # Local calendar day, not the UTC day of file_created_at - see domain/asset.py's local_date.
        return [CardSnapshot(id=asset.id, date=asset.local_date) for asset in assets]
