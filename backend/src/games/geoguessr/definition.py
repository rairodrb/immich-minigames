"""Geoguessr's entry in games/registry.py."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.geoguessr import daily
from games.geoguessr.content import LiveContent
from games.geoguessr.game import GAME_TYPE, MODE_DISTANCE_BETWEEN_GUESS, GeoguessrGame
from games.geoguessr.reports import REPORT_EXCLUSIONS
from games.geoguessr.round import GeoguessrRound
from games.geoguessr.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"content": LiveContent(ctx.content)}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={MODE_DISTANCE_BETWEEN_GUESS: ModeDefinition(GeoguessrGame, GeoguessrRound, _build_kwargs, daily)},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
