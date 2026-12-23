"""games/registry.py derives every per-(game_type, mode) table from each game's own DEFINITION, and
the API layer keeps a separate per-round DTO registry (api/dto/common.py). Nothing but these tests
keeps the two in step, or catches a game that declares settings/exclusions for a mode it doesn't
actually have."""

from api.dto.common import _REVEAL_BUILDERS, _ROUND_SPECS
from games.registry import DEFINITIONS, GAMES


def test_game_types_are_unique():
    game_types = [game.game_type for game in DEFINITIONS]
    assert len(game_types) == len(set(game_types))


def test_every_round_class_has_its_api_dtos():
    round_classes = {mode.round_class for mode in GAMES.values()}
    assert round_classes == set(_ROUND_SPECS)


def test_reveals_only_cover_registered_game_classes():
    game_classes = {mode.game_class for mode in GAMES.values()}
    assert set(_REVEAL_BUILDERS) <= game_classes


def test_settings_and_exclusions_only_name_real_modes():
    for game in DEFINITIONS:
        assert set(game.setting_specs) <= set(game.modes), game.game_type
        assert set(game.report_exclusions) <= set(game.modes), game.game_type
        assert set(game.mode_daily_setting_specs) <= set(game.modes), game.game_type


def test_every_mode_declares_its_report_exclusions():
    # An empty set is a valid answer ("no report reason applies"); a missing entry is an oversight.
    for game in DEFINITIONS:
        assert set(game.report_exclusions) == set(game.modes), game.game_type
