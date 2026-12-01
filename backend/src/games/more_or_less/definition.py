"""MoreOrLess's entry in games/registry.py. Its modes differ only in their data source, so each one
builds the same MoreOrLessGame around a different CandidateProvider."""

from collections.abc import Callable
from typing import Any

from games.definition import BuildContext, GameDefinition, ModeDefinition
from games.more_or_less import daily
from games.more_or_less.album_assets import AlbumAssetsProvider
from games.more_or_less.content import CandidateProvider
from games.more_or_less.game import (
    GAME_TYPE,
    MODE_ALBUM_ASSETS,
    MODE_PERSON_ASSETS,
    MODE_PERSON_BIRTH_DATE,
    MoreOrLessGame,
)
from games.more_or_less.person_assets import PersonAssetsProvider
from games.more_or_less.person_birth_date import PersonBirthDateProvider
from games.more_or_less.reports import REPORT_EXCLUSIONS
from games.more_or_less.round import MoreOrLessRound
from games.more_or_less.settings import DAILY_SETTING_SPECS, SETTING_SPECS
from games.ports import ContentQueries


def _mode(provider: Callable[[ContentQueries], CandidateProvider]) -> ModeDefinition:
    def build_kwargs(ctx: BuildContext) -> dict[str, Any]:
        return {"provider": provider(ctx.content), "mode": ctx.mode}

    return ModeDefinition(MoreOrLessGame, MoreOrLessRound, build_kwargs, daily)


DEFINITION = GameDefinition(
    game_type=GAME_TYPE,
    modes={
        MODE_PERSON_ASSETS: _mode(PersonAssetsProvider),
        MODE_ALBUM_ASSETS: _mode(AlbumAssetsProvider),
        MODE_PERSON_BIRTH_DATE: _mode(PersonBirthDateProvider),
    },
    setting_specs=SETTING_SPECS,
    daily_setting_specs=DAILY_SETTING_SPECS,
    report_exclusions=REPORT_EXCLUSIONS,
)
