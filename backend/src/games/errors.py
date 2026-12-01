"""Contract-only, like games/settings_spec.py and games/daily.py: the one exception every game
raises when the Immich library doesn't have enough content to start a game, fill a daily spec, or
create the next round. Its own type rather than a bare ValueError so the services catching it
(services/game_factory.py, services/games_service.py, services/daily_challenge_service.py) don't
also swallow real bugs - a malformed UUID, a date that won't parse - as "not enough content".
Re-exported by services/errors.py, which is where api/error_handlers.py maps it to a 422."""


class NotEnoughContentError(Exception):
    pass
