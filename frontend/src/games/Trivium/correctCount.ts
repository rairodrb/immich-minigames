import type { GameOut } from "../../api/types/common"
import type { TriviumRoundOut } from "../../api/types/trivium"

// "7 of 10" for a finished fixed-length game (config.max_rounds), null when it was played until the
// first mistake - there the count would always be "all but the last one".
export function fixedLengthResult(
  game: Pick<GameOut, "config" | "rounds">,
): { correct: number; total: number } | null {
  if (!game.config.max_rounds) return null
  const rounds = game.rounds as TriviumRoundOut[]
  return { correct: rounds.filter((r) => r.correct === true).length, total: rounds.length }
}
