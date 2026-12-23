"""Timeline's entry in games/registry.py."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.timeline import daily
from games.timeline.game import GAME_TYPE, TimelineGame
from games.timeline.modes import LIVE_CONTENT
from games.timeline.reports import REPORT_EXCLUSIONS
from games.timeline.round import TimelineRound
from games.timeline.settings import DAILY_SETTING_SPECS, MODE_DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"mode": ctx.mode, "content": LIVE_CONTENT[ctx.mode](ctx.content)}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={mode: ModeDefinition(TimelineGame, TimelineRound, _build_kwargs, daily) for mode in LIVE_CONTENT},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    mode_daily_setting_specs=MODE_DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
