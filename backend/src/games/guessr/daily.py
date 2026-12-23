"""Guessr's DailySupport implementation (games/daily.py's contract): generates a day's shared
content, decides which ids future days must avoid repeating, and builds the kwargs to replay it
against the *same* game class a normal game uses."""

from typing import Any
from uuid import UUID, uuid4

from games.errors import NotEnoughContentError
from games.guessr.content import ScriptedContent
from games.guessr.modes import GAME_CLASSES
from games.ports import ContentQueries, SimilarityQueries


def build_spec(mode: str, immich_service: ContentQueries, settings: dict[str, float]) -> dict[str, Any]:
    # has_next_round() never looks at the previous round's guess, so the real
    # has_next_round()/create_next_round() pair can drive this loop as-is, on a throwaway game built
    # from live content.
    game_class = GAME_CLASSES[mode]
    content = game_class.live_content_class(immich_service)
    game = game_class.start(id=uuid4(), content=content, settings=settings)
    total_rounds = game.total_rounds
    while len(game.rounds) < total_rounds:
        if not game.has_next_round():
            raise NotEnoughContentError(f"not enough content to fill {total_rounds} daily rounds for guessr/{mode}")
        game.rounds.append(game.create_next_round())
    return {
        "rounds": [
            {"main": round_.asset.to_dict(), "extras": [extra.to_dict() for extra in round_.extras]}
            for round_ in game.rounds
        ]
    }


def exclusion_ids(spec: dict[str, Any]) -> set[UUID]:
    return {UUID(round_["main"]["id"]) for round_ in spec["rounds"]}


def game_kwargs(
    mode: str,
    spec: dict[str, Any],
    settings: dict[str, float],
    *,
    rounds_played: int,
    immich_service: ContentQueries,
    ml_service: SimilarityQueries,
) -> dict[str, Any]:
    snapshot_class = GAME_CLASSES[mode].round_class.snapshot_class
    return {
        "content": ScriptedContent(snapshot_class, spec["rounds"], next_index=rounds_played),
        "settings": settings,
    }
