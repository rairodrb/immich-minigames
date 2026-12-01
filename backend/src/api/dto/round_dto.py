"""What the API layer needs per round class - declared by each game's own api/dto/<game>.py
(`ROUND_DTOS`, plus `REVEALS` for a game that reveals something once finished) and collected in
api/dto/common.py. The API-side twin of games/definition.py: kept out of games/ so the domain never
imports its own wire format."""

from collections.abc import Callable
from dataclasses import dataclass

from pydantic import BaseModel

from games.base import BaseGame


@dataclass(frozen=True)
class RoundDto:
    guess_schema: type[BaseModel]
    out_class: type[BaseModel]
    # Whether this round type has a meaningful pass/fail "correct" (MoreOrLess/Immichdle/
    # WhosThatPerson/Timeline/Trivium) vs. a continuous score with no such concept
    # (Geoguessr/Dateguessr).
    has_binary_correctness: bool


RevealBuilder = Callable[[BaseGame], BaseModel]
