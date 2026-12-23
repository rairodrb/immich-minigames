"""Admin-configurable settings for Timeline - see games/settings_spec.py for the contract,
games/registry.py for how every game's specs get assembled into one registry and
services/game_settings_service.py for how they're read/written."""

from games.settings_spec import CHAIN_LENGTH_SPEC, NO_REPEAT_DAYS_SPEC, SettingSpec
from games.timeline.game import MAX_CARDS, MIN_SEPARATION_DAYS, MODE_PERSONS, MODE_PICTURES
from games.timeline.round import TOLERANCE_DAYS

_MODE_SETTING_SPECS: list[SettingSpec] = [
    SettingSpec("tolerance_days", TOLERANCE_DAYS, "int", 0, 3650),
    SettingSpec("min_separation_days", MIN_SEPARATION_DAYS, "int", 0, 3650),
    SettingSpec("max_cards", MAX_CARDS, "int", 0, 500),  # 0 = no limit
]

SETTING_SPECS: dict[str, list[SettingSpec]] = {
    MODE_PICTURES: _MODE_SETTING_SPECS,
    MODE_PERSONS: _MODE_SETTING_SPECS,
}

# Timeline is chain-shaped like MoreOrLess: its daily build_spec pre-generates a chain, so every
# mode needs chain_length.
DAILY_SETTING_SPECS: list[SettingSpec] = [CHAIN_LENGTH_SPEC]

# Photos shouldn't repeat across days either. People have to: there are normally so few with a birth
# date that a single day already uses them all.
MODE_DAILY_SETTING_SPECS: dict[str, list[SettingSpec]] = {MODE_PICTURES: [NO_REPEAT_DAYS_SPEC]}
