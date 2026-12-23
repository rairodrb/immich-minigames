import pytest


def _create_game(logged_client) -> dict:
    response = logged_client.post("/api/v1/games", json={"type": "guessr", "mode": "fullguessr"})
    assert response.status_code == 201
    return response.json()


def _play(logged_client, game: dict, guess: dict):
    return logged_client.post(f"/api/v1/games/{game['id']}/rounds/{game['rounds'][-1]['id']}", json=guess)


def test_the_answer_is_redacted_until_the_round_is_played(logged_client):
    game = _create_game(logged_client)
    answers = ("actual_latitude", "actual_longitude", "actual_date", "distance_km", "days_off", "score_delta")

    [pending] = game["rounds"]
    assert (pending["game_type"], pending["mode"]) == ("guessr", "fullguessr")
    assert all(pending[key] is None for key in answers)

    response = _play(logged_client, game, {"latitude": 1.0, "longitude": 2.0, "date": "2020-01-01"})

    assert response.status_code == 200
    answered = response.json()["answered_round"]
    assert all(answered[key] is not None for key in answers)
    assert (answered["guess_latitude"], answered["guess_longitude"]) == (1.0, 2.0)
    assert answered["guess_date"] == "2020-01-01"


@pytest.mark.parametrize(
    "guess",
    [
        {"latitude": 1.0, "longitude": 2.0},
        {"date": "2020-01-01"},
        {"latitude": 200.0, "longitude": 2.0, "date": "2020-01-01"},
    ],
)
def test_half_a_guess_or_an_invalid_one_returns_422(logged_client, guess):
    assert _play(logged_client, _create_game(logged_client), guess).status_code == 422


@pytest.mark.parametrize("mode", ["geoguessr", "dateguessr"])
def test_a_full_guess_is_rejected_by_the_single_answer_modes(logged_client, mode):
    game = logged_client.post("/api/v1/games", json={"type": "guessr", "mode": mode}).json()

    response = _play(logged_client, game, {"latitude": 1.0, "longitude": 2.0, "date": "2020-01-01"})

    assert response.status_code == 422
