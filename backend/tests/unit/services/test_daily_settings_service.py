import pytest

from games.guessr import GAME_TYPE as GUESSR_TYPE
from games.guessr import MODE_GEOGUESSR
from games.more_or_less import GAME_TYPE as MORE_OR_LESS_TYPE
from games.more_or_less import MODE_PERSON_ASSETS
from games.timeline import GAME_TYPE as TIMELINE_TYPE
from games.timeline import MODE_PICTURES as TIMELINE_MODE_PICTURES
from persistence.daily import DailyConfigModel
from services.game_settings_service import InvalidGameSettingValueError, UnknownGameSettingError


@pytest.fixture(autouse=True)
def _clean_daily_configs(db_session):
    # Same rationale as test_game_settings_service.py's cleanup fixtures - daily_configs rows are
    # keyed by a fixed (game_type, mode), shared across every test in this file (no per-test DB
    # isolation, see conftest.py).
    def _clear():
        db_session.query(DailyConfigModel).filter(
            DailyConfigModel.game_type.in_([GUESSR_TYPE, MORE_OR_LESS_TYPE])
        ).delete(synchronize_session=False)
        db_session.commit()

    _clear()
    yield
    _clear()


class TestGetSpecsAndSettings:
    def test_includes_the_normal_specs_plus_no_repeat_days(self, daily_settings_service):
        specs = daily_settings_service.get_specs(GUESSR_TYPE, MODE_GEOGUESSR)

        keys = {s.key for s in specs}
        assert "decay_km" in keys  # inherited from GAME_SETTING_SPECS
        assert "no_repeat_days" in keys

    def test_more_or_less_gets_chain_length_instead_of_no_repeat_days(self, daily_settings_service):
        specs = daily_settings_service.get_specs(MORE_OR_LESS_TYPE, MODE_PERSON_ASSETS)

        keys = {s.key for s in specs}
        assert "chain_length" in keys
        assert "no_repeat_days" not in keys

    def test_timeline_persons_has_no_no_repeat_days(self, daily_settings_service):
        # Too few people have a birth date for a day to leave any unused for the next one.
        keys = {spec.key for spec in daily_settings_service.get_specs(TIMELINE_TYPE, "persons")}

        assert "chain_length" in keys
        assert "no_repeat_days" not in keys

    def test_timeline_gets_both_chain_length_and_no_repeat_days(self, daily_settings_service):
        # The first mode that needs both chain_length and no_repeat_days at once. The two tests
        # above already pin that Geoguessr/MoreOrLess keep their own single-spec behavior.
        specs = daily_settings_service.get_specs(TIMELINE_TYPE, TIMELINE_MODE_PICTURES)

        keys = {s.key for s in specs}
        assert "chain_length" in keys
        assert "no_repeat_days" in keys
        assert "tolerance_days" in keys  # inherited from GAME_SETTING_SPECS

    def test_no_row_means_disabled_with_defaults(self, daily_settings_service):
        enabled, values = daily_settings_service.get_config(GUESSR_TYPE, MODE_GEOGUESSR)

        assert enabled is False
        assert values["no_repeat_days"] == 30
        assert values["decay_km"] == 1500.0


class TestUpdateSettings:
    def test_can_enable_without_touching_values(self, daily_settings_service):
        enabled, values = daily_settings_service.update_settings(GUESSR_TYPE, MODE_GEOGUESSR, enabled=True)

        assert enabled is True
        assert values["decay_km"] == 1500.0  # untouched, still default

    def test_can_update_values_without_touching_enabled(self, daily_settings_service):
        daily_settings_service.update_settings(GUESSR_TYPE, MODE_GEOGUESSR, enabled=True)

        enabled, values = daily_settings_service.update_settings(
            GUESSR_TYPE, MODE_GEOGUESSR, values={"no_repeat_days": 10}
        )

        assert enabled is True  # unchanged by the values-only update
        assert values["no_repeat_days"] == 10

    def test_unknown_key_raises(self, daily_settings_service):
        with pytest.raises(UnknownGameSettingError):
            daily_settings_service.update_settings(GUESSR_TYPE, MODE_GEOGUESSR, values={"not_a_real_key": 1})

    def test_out_of_range_value_raises(self, daily_settings_service):
        with pytest.raises(InvalidGameSettingValueError):
            daily_settings_service.update_settings(GUESSR_TYPE, MODE_GEOGUESSR, values={"no_repeat_days": 400})


class TestResetSettings:
    def test_clears_value_overrides_but_keeps_enabled(self, daily_settings_service):
        daily_settings_service.update_settings(GUESSR_TYPE, MODE_GEOGUESSR, enabled=True, values={"no_repeat_days": 5})

        enabled, values = daily_settings_service.reset_settings(GUESSR_TYPE, MODE_GEOGUESSR)

        assert enabled is True  # "enabled no se resetea"
        assert values["no_repeat_days"] == 30
