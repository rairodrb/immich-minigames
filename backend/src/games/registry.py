"""The one list of games. Each game describes itself in its own `games/<game>/definition.py`
(games/definition.py's contract); everything below is derived from that list, so adding a game
means writing its package and adding its DEFINITION to DEFINITIONS - nothing else here changes.

Lives in `games/` (pure knowledge of which game/mode maps to what, no persistence/business logic)
rather than in a service: services/daily/challenge_service.py reads it too, and
services/daily/games_service.py depends on services/daily/challenge_service.py, so the registry can't sit
in either of them without an import cycle.

The API layer keeps its own per-game DTO registry (api/dto/common.py) - tests/unit/games/
test_registry_consistency.py checks the two cover the same games."""

from games.dateguessr.definition import DEFINITION as DATEGUESSR
from games.definition import GameDefinition, ModeDefinition
from games.geoguessr.definition import DEFINITION as GEOGUESSR
from games.immichdle.definition import DEFINITION as IMMICHDLE
from games.more_or_less.definition import DEFINITION as MORE_OR_LESS
from games.report_spec import ReportReason
from games.settings_spec import SettingSpec
from games.timeline.definition import DEFINITION as TIMELINE
from games.trivium.definition import DEFINITION as TRIVIUM
from games.whos_that_person.definition import DEFINITION as WHOS_THAT_PERSON

DEFINITIONS: list[GameDefinition] = [
    MORE_OR_LESS,
    GEOGUESSR,
    DATEGUESSR,
    IMMICHDLE,
    WHOS_THAT_PERSON,
    TIMELINE,
    TRIVIUM,
]

GAMES: dict[tuple[str, str], ModeDefinition] = {
    (game.game_type, mode): mode_definition for game in DEFINITIONS for mode, mode_definition in game.modes.items()
}

# Admin-editable settings per (game_type, mode).
GAME_SETTING_SPECS: dict[tuple[str, str], list[SettingSpec]] = {
    (game.game_type, mode): game.setting_specs.get(mode, []) for game in DEFINITIONS for mode in game.modes
}

# A daily plays with the same knobs as a normal game of that mode, plus the game's daily-only ones.
DAILY_SETTING_SPECS: dict[tuple[str, str], list[SettingSpec]] = {
    (game.game_type, mode): [*game.setting_specs.get(mode, []), *game.daily_setting_specs]
    for game in DEFINITIONS
    for mode in game.modes
}

# Open-report reasons that keep an entity out of each (game_type, mode)'s content - read only by
# services/reports_service.py's ReportsService.filter_for.
REPORT_EXCLUSIONS: dict[tuple[str, str], frozenset[ReportReason]] = {
    (game.game_type, mode): game.report_exclusions.get(mode, frozenset()) for game in DEFINITIONS for mode in game.modes
}
