"""Service-layer exceptions shared by more than one services/*.py module - kept in their own
module (rather than living in whichever service defined them first) specifically to avoid a
circular import: services/daily_games_service.py's DailyGamesService.create_daily_game delegates
challenge generation to services/daily_challenge_service.py's DailyChallengeService, which needs to
raise the very same NotEnoughContentError services/game_factory.py already raises for a live game's
start() failures.

Also holds every game-lifecycle exception the games/daily/scores services raise (GameNotFoundError
and friends below) - living here (rather than in whichever service raises it) is what lets
api/error_handlers.py's exception->status table import them without importing those services'
own dependencies just to read a table of exception types. Every service and DTO module that raises
or catches one of these imports it from here directly.

NotEnoughContentError itself is defined in games/errors.py - the games raise it (the library
doesn't have enough named people/faces/located assets to start a game, fill a daily spec or play
the next round) - and is re-exported here unchanged, so the services and the 422 mapping in
api/error_handlers.py catch exactly that and never a stray ValueError from a real bug."""

from games.errors import NotEnoughContentError

__all__ = [
    "DailyAlreadyPlayedError",
    "DailyNotEnabledError",
    "GameNotFoundError",
    "GameOwnershipError",
    "NotEnoughContentError",
    "RoundNotPendingError",
    "UnsupportedGameError",
]


class UnsupportedGameError(Exception):
    pass


class GameNotFoundError(Exception):
    pass


class GameOwnershipError(Exception):
    pass


class RoundNotPendingError(Exception):
    pass


class DailyNotEnabledError(Exception):
    """Raised by create_daily_game when the (game_type, mode) isn't in today's daily rotation
    (either genuinely unsupported, or a real mode the admin hasn't enabled) - main.py maps this to
    a 404."""


class DailyAlreadyPlayedError(Exception):
    """Raised by create_daily_game when the caller already has a game for today's challenge of
    this (game_type, mode) - one attempt per day. main.py maps this to a 409."""
