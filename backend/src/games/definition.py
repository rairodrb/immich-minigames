"""The contract every game package fills in once, in its own `games/<game>/definition.py`:
everything the rest of the app needs to know about it - which classes play each mode, how to
build them, their admin settings, daily support and which open reports exclude content. Contract
only: no game lives here, and games/registry.py is the single list that collects them.

Declaring this per game (rather than one dict per concern assembled centrally) is what makes
adding a game a change inside its own package plus one line in the registry."""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from games.base import BaseGame, BaseRound
from games.daily import DailyAnswer, DailySupport
from games.ports import ContentQueries, SimilarityQueries
from games.report_spec import ReportReason
from games.settings_spec import SettingSpec


@dataclass(frozen=True)
class BuildContext:
    """What a game can be built from. `content` is already wrapped for whatever exclusions apply
    (open reports) by the time a game sees it."""

    content: ContentQueries
    ml: SimilarityQueries
    mode: str


@dataclass(frozen=True)
class ModeDefinition:
    game_class: type[BaseGame]
    round_class: type[BaseRound]
    # The game class's own constructor/start() kwargs for a live game, beyond `settings` (which the
    # factory always adds).
    build_kwargs: Callable[[BuildContext], dict[str, Any]]
    # This mode's `games/<game>/daily.py` module, or None if it isn't offered as a daily.
    daily: DailySupport | None = None
    # Reads the answer out of a daily spec, for a mode with a single one per day - None otherwise.
    daily_answer: Callable[[dict[str, Any]], DailyAnswer] | None = None


@dataclass(frozen=True)
class GameDefinition:
    game_type: str
    modes: dict[str, ModeDefinition]
    # Admin-editable settings, keyed by mode.
    setting_specs: dict[str, list[SettingSpec]]
    # Extra settings that only apply to this game's daily challenges, shared by every mode.
    daily_setting_specs: list[SettingSpec] = field(default_factory=list)
    # The same, for one that only some modes have, keyed by mode.
    mode_daily_setting_specs: dict[str, list[SettingSpec]] = field(default_factory=dict)
    # Open-report reasons that keep an entity out of a mode's content, keyed by mode.
    report_exclusions: dict[str, frozenset[ReportReason]] = field(default_factory=dict)
