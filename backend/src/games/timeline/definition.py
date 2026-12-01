"""Timeline's entry in games/registry.py."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.timeline import daily
from games.timeline.content import LiveContent
from games.timeline.game import GAME_TYPE, MODE_ARCADE, TimelineGame
from games.timeline.reports import REPORT_EXCLUSIONS
from games.timeline.round import TimelineRound
from games.timeline.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"content": LiveContent(ctx.content)}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={MODE_ARCADE: ModeDefinition(TimelineGame, TimelineRound, _build_kwargs, daily)},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
