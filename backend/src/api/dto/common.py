"""DTOs and glue shared across every game - see api/dto/__init__.py. `RoundOut` is a discriminated
union keyed by a `game_type` field the *server* sets (one variant per game/mode) - this is the
first second game, so the response shape generalizes here instead of staying hardcoded to
MoreOrLess. The request side (`parse_guess`) is deliberately not a discriminated union: `game_id`
already fixes a round's game/mode server-side (see api/games_api.py), so asking the client to also echo
back `game_type` in the guess body would be redundant - and worse, if it disagreed with the game's
actual type, nothing would catch the mismatch before it reached the domain layer as a
wrongly-shaped guess.

`_round_out_tag` (not a plain `Field(discriminator="game_type")`) exists because some games have
modes with differently shaped rounds sharing one `game_type` (Immichdle, Guessr) - a plain
single-field discriminator can't map one literal value to two classes (pydantic raises at class-
definition time: "Value 'immichdle' for discriminator 'game_type' mapped to multiple choices").
Those round DTOs carry a `mode` field for exactly this reason; every other game still discriminates
on `game_type` alone.

Everything that doesn't spread across every game/mode lives in a sibling module instead
(api/dto/persons.py, albums.py, records.py, leaderboard.py, daily.py, admin.py, config.py),
keeping this file scoped to what's genuinely cross-game.
"""

from datetime import date, datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, Discriminator, Tag

from api.dto import guessr, immichdle, more_or_less, timeline, trivium, whos_that_person
from api.dto.guessr import (
    DateguessrPlayRoundIn,
    DateguessrRoundOut,
    FullguessrPlayRoundIn,
    FullguessrRoundOut,
    GeoguessrPlayRoundIn,
    GeoguessrRoundOut,
)
from api.dto.immichdle import (
    AlbumdlePlayRoundIn,
    AlbumdleRevealOut,
    AlbumdleRoundOut,
    ImmichdlePlayRoundIn,
    ImmichdleRoundOut,
    PersondleRevealOut,
)
from api.dto.more_or_less import MoreOrLessPlayRoundIn, MoreOrLessRoundOut
from api.dto.round_dto import RevealBuilder, RoundDto
from api.dto.timeline import TimelinePlayRoundIn, TimelineRoundOut
from api.dto.trivium import TriviumPlayRoundIn, TriviumRoundOut
from api.dto.whos_that_person import WhosThatPersonPlayRoundIn, WhosThatPersonRoundOut
from games.base import BaseGame, BaseRound
from services.errors import UnsupportedGameError
from services.scores_service import RecentGame


class CreateGameIn(BaseModel):
    type: str
    mode: str


def _round_out_tag(v: Any) -> str:
    """Discriminator callable for RoundOut - see module docstring. A game whose modes have their
    own round DTOs is tagged "<game_type>:<mode>", every other one by game_type alone."""
    game_type = v.get("game_type") if isinstance(v, dict) else v.game_type
    if game_type not in ("immichdle", "guessr"):
        return game_type
    mode = v.get("mode") if isinstance(v, dict) else v.mode
    return f"{game_type}:{mode}"


RoundOut = Annotated[
    Annotated[MoreOrLessRoundOut, Tag("more-or-less")]
    | Annotated[GeoguessrRoundOut, Tag("guessr:geoguessr")]
    | Annotated[DateguessrRoundOut, Tag("guessr:dateguessr")]
    | Annotated[FullguessrRoundOut, Tag("guessr:fullguessr")]
    | Annotated[ImmichdleRoundOut, Tag("immichdle:person")]
    | Annotated[AlbumdleRoundOut, Tag("immichdle:album")]
    | Annotated[WhosThatPersonRoundOut, Tag("whos-that-person")]
    | Annotated[TimelineRoundOut, Tag("timeline")]
    | Annotated[TriviumRoundOut, Tag("trivium")],
    Discriminator(_round_out_tag),
]


_ROUND_SPECS: dict[type[BaseRound], RoundDto] = {
    **more_or_less.ROUND_DTOS,
    **guessr.ROUND_DTOS,
    **immichdle.ROUND_DTOS,
    **whos_that_person.ROUND_DTOS,
    **timeline.ROUND_DTOS,
    **trivium.ROUND_DTOS,
}


def _round_spec(round_: BaseRound) -> RoundDto:
    spec = _ROUND_SPECS.get(type(round_))
    if spec is None:
        raise UnsupportedGameError(f"unsupported round type: {type(round_).__name__}")
    return spec


# Absent from this dict is exactly "no reveal for this game" - most games have nothing to reveal.
_REVEAL_BUILDERS: dict[type[BaseGame], RevealBuilder] = {**immichdle.REVEALS}


def reveal_for(game: BaseGame) -> PersondleRevealOut | AlbumdleRevealOut | None:
    """The finished game's reveal, or None - while still in progress (revealing it would be a
    straight cheat) or for a game with nothing to reveal."""
    build_reveal = _REVEAL_BUILDERS.get(type(game))
    return build_reveal(game) if build_reveal is not None and game.finished else None


def round_out_from_round(
    round_: BaseRound,
) -> (
    MoreOrLessRoundOut
    | GeoguessrRoundOut
    | DateguessrRoundOut
    | FullguessrRoundOut
    | ImmichdleRoundOut
    | AlbumdleRoundOut
    | WhosThatPersonRoundOut
    | TimelineRoundOut
    | TriviumRoundOut
):
    return _round_spec(round_).out_class.from_round(round_)


# Every game's guess body, for the OpenAPI schema and FastAPI's first validation pass. Each member
# forbids extra keys and no two have the same set of keys, so a body can only ever match one of them - which
# is what lets the client send just the guess, without a game_type to pick the schema.
PlayRoundIn = (
    MoreOrLessPlayRoundIn
    | GeoguessrPlayRoundIn
    | DateguessrPlayRoundIn
    | FullguessrPlayRoundIn
    | ImmichdlePlayRoundIn
    | AlbumdlePlayRoundIn
    | WhosThatPersonPlayRoundIn
    | TimelinePlayRoundIn
    | TriviumPlayRoundIn
)


def parse_guess(round_: BaseRound, body: BaseModel) -> Any:
    """Re-validates an already-parsed guess against the schema of the round it's for - the caller
    (api/games_api.py's play_round) has already loaded the game, so the round, not the body, decides which
    schema applies. A body that's valid for some *other* game fails here. The round is passed as
    pydantic's `context` so a schema that needs it (TimelinePlayRoundIn's board-length upper bound)
    can check against it. Raises pydantic.ValidationError on a mismatched or invalid body."""
    schema = _round_spec(round_).guess_schema
    return schema.model_validate(body.model_dump(), context={"round": round_}).to_domain()


class GameOut(BaseModel):
    id: UUID
    type: str
    mode: str
    score: int
    finished: bool
    rounds: list[RoundOut]
    # Only ever populated once a game whose class is in _REVEAL_BUILDERS above is finished (today:
    # Persondle/Albumdle's mystery target) - null for every other game/mode and for one of these
    # two still in progress, where revealing it would be a straight cheat.
    reveal: PersondleRevealOut | AlbumdleRevealOut | None = None
    # Live, admin-configurable values this game's UI needs (BaseGame.client_config) - e.g.
    # Geoguessr's total_rounds, Trivium's answer_time_seconds. Empty for most games.
    config: dict[str, int | float] = {}
    # Set only for a daily-challenge game (see games/base.py's BaseGame.
    # daily_challenge_date), null for every normal game. Lets the frontend tell a resumed/loaded
    # game is a daily one on a fresh page load (no separate "Nuevo juego" affordance, no re-offer
    # to play) and titles the rounds-review page.
    daily_challenge_date: date | None = None

    @classmethod
    def from_game(cls, game: BaseGame) -> "GameOut":
        reveal = reveal_for(game)

        return cls(
            id=game.id,
            type=game.game_type,
            mode=game.mode,
            score=game.score,
            finished=game.finished,
            rounds=[round_out_from_round(r) for r in game.rounds],
            reveal=reveal,
            config=game.client_config(),
            daily_challenge_date=game.daily_challenge_date,
        )


# -- resumable games (see GamesService.get_current_game/get_recent_games) ---


class CurrentGameOut(BaseModel):
    # A wrapper, not a 404 - "no active game" is the expected result on every idle-screen visit,
    # not an error the frontend needs to distinguish from a real failure.
    game: GameOut | None

    @classmethod
    def from_game(cls, game: BaseGame | None) -> "CurrentGameOut":
        return cls(game=GameOut.from_game(game) if game is not None else None)


class RecentGameOut(BaseModel):
    id: UUID
    game_type: str
    mode: str
    score: int
    finished: bool
    abandoned: bool
    created_at: datetime
    # Whether this was a daily-challenge game (see GamesService.get_recent_games).
    is_daily: bool

    @classmethod
    def from_recent_game(cls, recent: RecentGame) -> "RecentGameOut":
        return cls(
            id=recent.id,
            game_type=recent.game_type,
            mode=recent.mode,
            score=recent.score,
            finished=recent.finished,
            abandoned=recent.abandoned,
            created_at=recent.created_at,
            is_daily=recent.is_daily,
        )


class RecentGamesOut(BaseModel):
    games: list[RecentGameOut]

    @classmethod
    def from_recent_games(cls, games: list[RecentGame]) -> "RecentGamesOut":
        return cls(games=[RecentGameOut.from_recent_game(g) for g in games])


class PlayRoundOut(BaseModel):
    # Binary-guess concept (MoreOrLess) - null for games with a continuous score (Geoguessr).
    correct: bool | None
    score_delta: int
    score: int
    finished: bool
    # The just-answered round, now with its answer revealed - lets the frontend show it without a
    # follow-up GET /games/{id} just to read the revealed fields.
    answered_round: RoundOut
    next_round: RoundOut | None
    # Same as GameOut.reveal, filled in on the guess that finishes the game - so the frontend can
    # show who/what the target was straight from this response, with no follow-up GET.
    reveal: PersondleRevealOut | AlbumdleRevealOut | None = None

    @classmethod
    def from_answered(cls, game: BaseGame, answered_round: BaseRound) -> "PlayRoundOut":
        next_round = None if game.finished else round_out_from_round(game.current_round)
        correct = answered_round.correct if _round_spec(answered_round).has_binary_correctness else None
        return cls(
            correct=correct,
            score_delta=answered_round.score_delta,
            score=game.score,
            finished=game.finished,
            answered_round=round_out_from_round(answered_round),
            next_round=next_round,
            reveal=reveal_for(game),
        )
