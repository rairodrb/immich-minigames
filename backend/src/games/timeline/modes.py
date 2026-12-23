"""Where each Timeline mode's cards come from - the one list to extend when adding a mode."""

from games.timeline.content import LiveContent
from games.timeline.game import MODE_PERSONS, MODE_PICTURES
from games.timeline.persons import PersonsContent
from games.timeline.pictures import PicturesContent

LIVE_CONTENT: dict[str, type[LiveContent]] = {MODE_PICTURES: PicturesContent, MODE_PERSONS: PersonsContent}
