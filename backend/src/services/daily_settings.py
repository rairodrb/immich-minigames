"""Admin-editable per-(game_type, mode) daily configuration: whether that mode is in the daily rotation
at all (the "Activar juego diario" checkbox), plus its daily-only setting overrides (see
persistence/daily.py's DailyConfigModel).

Mirrors services/game_settings_service.py closely (same SettingSpec dataclass, same
get/update/reset-settings shape) with two differences: its specs are games/registry.py's
DAILY_SETTING_SPECS - a mode's normal settings plus its game's daily-only ones (a daily game plays
with the same knobs a normal game does, just possibly different values); and there's an `enabled`
flag alongside the values, which `reset_settings` deliberately leaves untouched (only the value
overrides reset to defaults)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from games.registry import DAILY_SETTING_SPECS
from games.settings_spec import SettingSpec
from persistence.daily import DailyConfigModel
from services.game_settings_service import (
    InvalidGameSettingValueError,  # noqa: F401 (re-exported - same error type this service raises)
    UnknownGameSettingError,
    validate_setting_value,
)


class DailySettingsService:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_specs(self, game_type: str, mode: str) -> list[SettingSpec]:
        return DAILY_SETTING_SPECS.get((game_type, mode), [])

    def is_enabled(self, game_type: str, mode: str) -> bool:
        row = self._session.get(DailyConfigModel, (game_type, mode))
        return row.enabled if row is not None else False

    def list_enabled(self) -> list[tuple[str, str]]:
        """Every (game_type, mode) currently in the daily rotation - `GET /daily`'s menu listing
        (services/daily_status.py's get_daily_status) iterates this rather than every known mode,
        so a disabled mode simply doesn't show up (existing in-progress games stay playable by id
        regardless, only the menu card disappears)."""
        rows = self._session.execute(
            select(DailyConfigModel.game_type, DailyConfigModel.mode).where(DailyConfigModel.enabled.is_(True))
        ).all()
        return [(game_type, mode) for game_type, mode in rows]

    def get_settings(self, game_type: str, mode: str) -> dict[str, float]:
        """Effective daily-only values for this (game_type, mode) - every spec's default,
        overridden by whatever's persisted. Read fresh every time a challenge is generated (see
        services/daily_challenge_service.py), same "always live, never cached" rationale as
        GameSettingsService.get_settings - the *challenge* is what freezes these, not this call."""
        defaults = {spec.key: spec.default for spec in self.get_specs(game_type, mode)}
        row = self._session.get(DailyConfigModel, (game_type, mode))
        if row is None:
            return defaults
        return {**defaults, **row.values}

    def get_config(self, game_type: str, mode: str) -> tuple[bool, dict[str, float]]:
        return self.is_enabled(game_type, mode), self.get_settings(game_type, mode)

    def update_settings(
        self, game_type: str, mode: str, *, enabled: bool | None = None, values: dict[str, float] | None = None
    ) -> tuple[bool, dict[str, float]]:
        if values:
            specs = {spec.key: spec for spec in self.get_specs(game_type, mode)}
            for key, value in values.items():
                spec = specs.get(key)
                if spec is None:
                    raise UnknownGameSettingError(f"{game_type}/{mode} has no daily setting {key!r}")
                validate_setting_value(spec, value)

        row = self._session.get(DailyConfigModel, (game_type, mode))
        if row is None:
            row = DailyConfigModel(game_type=game_type, mode=mode, enabled=False, values={})
            self._session.add(row)
        if enabled is not None:
            row.enabled = enabled
        if values:
            row.values = {**row.values, **values}
        self._session.commit()
        return self.get_config(game_type, mode)

    def reset_settings(self, game_type: str, mode: str) -> tuple[bool, dict[str, float]]:
        """Clears value overrides back to defaults - `enabled` is untouched, so the row itself is
        never deleted outright (unlike GameSettingsService.reset_settings, which has no other
        field worth preserving)."""
        row = self._session.get(DailyConfigModel, (game_type, mode))
        if row is not None:
            row.values = {}
            self._session.commit()
        return self.get_config(game_type, mode)
