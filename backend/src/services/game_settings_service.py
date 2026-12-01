"""Reads/writes per-(game_type, mode) admin overrides of the settings each game declared
(games/registry.py's GAME_SETTING_SPECS), persisted in persistence/game_settings.py."""

import math

from sqlalchemy.orm import Session

from app_errors import InvalidInputError
from games.registry import GAME_SETTING_SPECS
from games.settings_spec import SettingSpec, ValueType  # noqa: F401 (ValueType re-exported for callers)
from persistence.game_settings import GameSettingsModel


class UnknownGameSettingError(InvalidInputError):
    code = "unknown_game_setting"


class InvalidGameSettingValueError(InvalidInputError):
    code = "invalid_game_setting_value"


def effective_values(specs: list[SettingSpec], overrides: dict[str, float] | None) -> dict[str, float]:
    """Every spec's default, overridden by whatever's persisted - shared with
    services/daily/settings.py, whose daily overrides follow the same shape."""
    defaults = {spec.key: spec.default for spec in specs}
    return defaults if overrides is None else {**defaults, **overrides}


def validate_values(specs: list[SettingSpec], values: dict[str, float], *, what: str) -> None:
    """Admin input for an update: every key must be one of `specs`, and every value within its
    spec's bounds. `what` names the target in the error (e.g. "geoguessr/standard")."""
    by_key = {spec.key: spec for spec in specs}
    for key, value in values.items():
        spec = by_key.get(key)
        if spec is None:
            raise UnknownGameSettingError(f"{what} has no setting {key!r}")
        _validate_setting_value(spec, value)


def _validate_setting_value(spec: SettingSpec, value: float) -> None:
    # Checked first, before any arithmetic on value - Python's JSON parser accepts the
    # NaN/Infinity literals, and NaN compares False to everything (so it'd sail past min/max
    # below) while int(nan) raises a raw ValueError instead of the typed error here.
    if not math.isfinite(value):
        raise InvalidGameSettingValueError(f"{spec.key} must be a finite number")
    if value < spec.min_value:
        raise InvalidGameSettingValueError(f"{spec.key} must be >= {spec.min_value}")
    if value > spec.max_value:
        raise InvalidGameSettingValueError(f"{spec.key} must be <= {spec.max_value}")
    if spec.value_type == "int" and value != int(value):
        raise InvalidGameSettingValueError(f"{spec.key} must be a whole number")
    if spec.value_type == "bool" and value not in (0, 1):
        raise InvalidGameSettingValueError(f"{spec.key} must be 0 or 1")


class GameSettingsService:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_specs(self, game_type: str, mode: str) -> list[SettingSpec]:
        return GAME_SETTING_SPECS.get((game_type, mode), [])

    def get_settings(self, game_type: str, mode: str) -> dict[str, float]:
        """Effective values for this (game_type, mode) - every spec's default, overridden by
        whatever's persisted. Called on every game start/load
        (services/game_factory.py's GameFactory.kwargs_for), deliberately re-read live every time rather
        than cached, so an admin change takes effect on the very next round played, not just new
        games."""
        row = self._session.get(GameSettingsModel, (game_type, mode))
        return effective_values(self.get_specs(game_type, mode), None if row is None else row.values)

    def update_settings(self, game_type: str, mode: str, values: dict[str, float]) -> dict[str, float]:
        validate_values(self.get_specs(game_type, mode), values, what=f"{game_type}/{mode}")

        row = self._session.get(GameSettingsModel, (game_type, mode))
        if row is None:
            row = GameSettingsModel(game_type=game_type, mode=mode, values={})
            self._session.add(row)
        row.values = {**row.values, **values}
        self._session.commit()
        return self.get_settings(game_type, mode)

    def reset_settings(self, game_type: str, mode: str) -> dict[str, float]:
        row = self._session.get(GameSettingsModel, (game_type, mode))
        if row is not None:
            self._session.delete(row)
            self._session.commit()
        return self.get_settings(game_type, mode)
