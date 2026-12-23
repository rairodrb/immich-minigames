"""Who'sThatPerson's entry in games/registry.py. Besides its content seam, the game queries Immich
directly to resolve the names behind a guess."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.whos_that_person import daily
from games.whos_that_person.content import LiveContent
from games.whos_that_person.game import GAME_TYPE, MODE_NAMED_FACES, WhosThatPersonGame
from games.whos_that_person.reports import REPORT_EXCLUSIONS
from games.whos_that_person.round import WhosThatPersonRound
from games.whos_that_person.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"content": LiveContent(ctx.content), "immich_service": ctx.content}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={MODE_NAMED_FACES: ModeDefinition(WhosThatPersonGame, WhosThatPersonRound, _build_kwargs, daily)},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
