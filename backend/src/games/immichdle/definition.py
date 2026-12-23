"""Immichdle's entry in games/registry.py - two modes with their own game/round classes, both
needing Immich-ML for their similarity clue."""

from typing import Any
from uuid import UUID

from games.daily import DailyAnswer
from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.immichdle import daily
from games.immichdle.albumdle import AlbumdleGame, AlbumdleRound
from games.immichdle.game import GAME_TYPE, MODE_ALBUM, MODE_PERSON
from games.immichdle.persondle import PersondleGame, PersondleRound
from games.immichdle.reports import REPORT_EXCLUSIONS
from games.immichdle.settings import DAILY_SETTING_SPECS, SETTING_SPECS


def _build_kwargs(ctx: BuildContext) -> dict[str, Any]:
    return {"immich_service": ctx.content, "ml_service": ctx.ml}


def _daily_person(spec: dict[str, Any]) -> DailyAnswer:
    return DailyAnswer("person", UUID(spec["target"]["id"]), spec["target"]["name"])


def _daily_album(spec: dict[str, Any]) -> DailyAnswer:
    return DailyAnswer("album", UUID(spec["target"]["id"]), spec["target"]["name"])


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={
        MODE_PERSON: ModeDefinition(PersondleGame, PersondleRound, _build_kwargs, daily, _daily_person),
        MODE_ALBUM: ModeDefinition(AlbumdleGame, AlbumdleRound, _build_kwargs, daily, _daily_album),
    },
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
