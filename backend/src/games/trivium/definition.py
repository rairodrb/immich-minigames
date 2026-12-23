"""Trivium's entry in games/registry.py. Every mode plays the same TriviumGame; what changes is the
mode's question-type bank (games/trivium/modes.py)."""

from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.trivium import daily
from games.trivium.game import GAME_TYPE, TriviumGame
from games.trivium.modes import MODES
from games.trivium.reports import REPORT_EXCLUSIONS
from games.trivium.round import TriviumRound
from games.trivium.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"immich_service": ctx.content, "mode": ctx.mode, "question_types": MODES[ctx.mode]}


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={mode: ModeDefinition(TriviumGame, TriviumRound, _build_kwargs, daily) for mode in MODES},
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
