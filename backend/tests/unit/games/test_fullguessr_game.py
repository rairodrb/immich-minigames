from datetime import date, timedelta
from uuid import uuid4

from games.guessr.content import ScriptedContent
from games.guessr.fullguessr import (
    FullguessrGame,
    FullguessrLiveContent,
    FullguessrRound,
    PlaceAndDate,
    PlaceAndDateSnapshot,
)
from games.guessr.game import MAX_EXTRA_ASSETS, TOTAL_ROUNDS
from games.guessr.geoguessr import haversine_km
from games.guessr.round import MAX_SCORE

_DAY = date(2020, 6, 15)
_FAR_DAY = date(1800, 1, 1)


def _round() -> FullguessrRound:
    asset = PlaceAndDateSnapshot(id=uuid4(), latitude=0.0, longitude=0.0, date=_DAY)
    return FullguessrRound(id=uuid4(), game_id=uuid4(), round_index=1, asset=asset)


def _score(latitude: float, longitude: float, day: date, settings: dict[str, float] | None = None) -> int:
    round_ = _round()
    round_.guess = PlaceAndDate(latitude=latitude, longitude=longitude, date=day)
    return round_.calculate_score(settings)


class TestFullguessrScoring:
    def test_both_right_gives_the_same_maximum_as_the_other_modes(self):
        assert _score(0.0, 0.0, _DAY) == MAX_SCORE

    def test_each_half_is_worth_half_the_round(self):
        assert _score(0.0, 0.0, _FAR_DAY) == MAX_SCORE / 2
        assert _score(0.0, 180.0, _DAY) == MAX_SCORE / 2

    def test_both_far_off_gives_nothing(self):
        assert _score(0.0, 180.0, _FAR_DAY) == 0

    def test_each_half_follows_its_own_setting(self):
        near_miss = (10.0, 0.0, _DAY + timedelta(days=100))
        default = _score(*near_miss)
        assert _score(*near_miss, {"decay_km": 1.0}) < default
        assert _score(*near_miss, {"decay_days": 1.0}) < default


class TestFullguessrGame:
    def test_plays_five_rounds_on_located_photos(self, immich_service):
        game = FullguessrGame.start(id=uuid4(), content=FullguessrLiveContent(immich_service))
        shown = list(game.current_round.shown_entities)

        while not game.finished:
            asset = game.current_round.asset
            result = game.play_round(PlaceAndDate(latitude=asset.latitude, longitude=asset.longitude, date=asset.date))
            assert result.score_delta == MAX_SCORE
            if not game.finished:
                assert not (set(game.current_round.shown_entities) & set(shown))
                shown.extend(game.current_round.shown_entities)

        assert len(game.rounds) == TOTAL_ROUNDS
        assert game.score == MAX_SCORE * TOTAL_ROUNDS

    def test_extras_share_both_the_place_and_the_day(self, immich_service):
        game = FullguessrGame.start(id=uuid4(), content=FullguessrLiveContent(immich_service))

        while not game.finished:
            round_ = game.current_round
            main = round_.asset
            assert len(round_.extras) <= MAX_EXTRA_ASSETS
            for extra in round_.extras:
                assert extra.date == main.date
                assert haversine_km(main.latitude, main.longitude, extra.latitude, extra.longitude) <= 0.5
            game.play_round(PlaceAndDate(latitude=0.0, longitude=0.0, date=_DAY))


class TestFullguessrPersistence:
    def test_a_round_survives_its_payload(self):
        round_ = _round()
        round_.guess = PlaceAndDate(latitude=1.5, longitude=-2.5, date=date(2021, 1, 2))

        loaded = FullguessrRound.from_payload(round_.id, round_.game_id, 1, round_.to_payload(), 10)

        assert loaded.asset == round_.asset
        assert loaded.guess == round_.guess
        assert loaded.days_off == round_.days_off

    def test_a_daily_spec_replays_its_rounds(self):
        spec = [{"main": _round().asset.to_dict(), "extras": []} for _ in range(2)]
        game = FullguessrGame.start(
            id=uuid4(), content=ScriptedContent(PlaceAndDateSnapshot, spec), settings={"total_rounds": 2}
        )
        game.play_round(PlaceAndDate(latitude=0.0, longitude=0.0, date=_DAY))

        assert [round_.asset.to_dict() for round_ in game.rounds] == [entry["main"] for entry in spec]
