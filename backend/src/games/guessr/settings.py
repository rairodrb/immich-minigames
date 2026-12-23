"""Admin-configurable settings for Guessr - see games/settings_spec.py for the contract,
games/registry.py for how every game's specs get assembled into one registry and
services/game_settings_service.py for how they're read/written."""

from games.guessr.dateguessr import DECAY_DAYS, FLAT_SCORE_DAYS
from games.guessr.game import MAX_EXTRA_ASSETS, MODE_DATEGUESSR, MODE_FULLGUESSR, MODE_GEOGUESSR, TOTAL_ROUNDS
from games.guessr.geoguessr import DECAY_KM, FLAT_SCORE_RADIUS_KM
from games.guessr.round import MAX_SCORE
from games.settings_spec import NO_REPEAT_DAYS_SPEC, SettingSpec

_COMMON_SPECS = [
    SettingSpec("total_rounds", TOTAL_ROUNDS, "int", 1, 50),
    SettingSpec("max_score", MAX_SCORE, "int", 1, 100000),
    SettingSpec("max_extra_assets", MAX_EXTRA_ASSETS, "int", 0, 20),
]

_LOCATION_SPECS = [
    SettingSpec("flat_score_radius_km", FLAT_SCORE_RADIUS_KM, "float", 0, 20000),
    SettingSpec("decay_km", DECAY_KM, "float", 0.01, 20000),
]

_DATE_SPECS = [
    SettingSpec("flat_score_days", FLAT_SCORE_DAYS, "int", 0, 36500),
    SettingSpec("decay_days", DECAY_DAYS, "float", 0.01, 36500),
]

SETTING_SPECS: dict[str, list[SettingSpec]] = {
    MODE_GEOGUESSR: [*_COMMON_SPECS, *_LOCATION_SPECS],
    MODE_DATEGUESSR: [*_COMMON_SPECS, *_DATE_SPECS],
    MODE_FULLGUESSR: [*_COMMON_SPECS, *_LOCATION_SPECS, *_DATE_SPECS],
}

# Its content is concrete assets, so its daily rotation needs a no-repeat window like every game
# except MoreOrLess.
DAILY_SETTING_SPECS: list[SettingSpec] = [NO_REPEAT_DAYS_SPEC]
