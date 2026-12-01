"""Personal-best records DTOs (see ScoresService.get_personal_records)."""

from pydantic import BaseModel, ConfigDict

from services.scores_service import GameRecord


class GameRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    game_type: str
    mode: str
    best_score: int


class GameRecordsOut(BaseModel):
    records: list[GameRecordOut]

    @classmethod
    def from_records(cls, records: list[GameRecord]) -> "GameRecordsOut":
        return cls(records=[GameRecordOut.model_validate(r) for r in records])
