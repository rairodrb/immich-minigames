"""Guessr's entry in games/registry.py."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.guessr import daily
from games.guessr.game import GAME_TYPE
from games.guessr.modes import GAME_CLASSES
from games.guessr.reports import REPORT_EXCLUSIONS
from games.guessr.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"content": GAME_CLASSES[ctx.mode].live_content_class(ctx.content)}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={
        mode: ModeDefinition(game_class, game_class.round_class, _build_kwargs, daily)
        for mode, game_class in GAME_CLASSES.items()
    },
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
