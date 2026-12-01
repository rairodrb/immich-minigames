"""Dateguessr's entry in games/registry.py."""

from typing import Any

from games.dateguessr import daily
from games.dateguessr.content import LiveContent
from games.dateguessr.game import GAME_TYPE, MODE_DAYS_TO_DATE, DateguessrGame
from games.dateguessr.reports import REPORT_EXCLUSIONS
from games.dateguessr.round import DateguessrRound
from games.dateguessr.settings import DAILY_SETTING_SPECS, SETTING_SPECS
from games.definition import BuildContext, GameDefinition, ModeDefinition


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"content": LiveContent(ctx.content)}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={MODE_DAYS_TO_DATE: ModeDefinition(DateguessrGame, DateguessrRound, _build_kwargs, daily)},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
