import type { TriviumRoundOut } from "../../api/types/trivium"
import type { ResultLevel } from "../shared/resultLevel"

// Fallback only - the real value always comes from the started game's own config.answer_time_seconds
// (see useRoundGame's GameState), which reflects whatever an admin has it configured to. This is
// just what a round briefly runs on for the one render before that's known.
export const DEFAULT_ANSWER_TIME_SECONDS = 10

// A correct answer is "good" within the first half of the answer window and "mid" after it.
export function answerLevel(
  round: Pick<TriviumRoundOut, "correct" | "elapsed_ms">,
  answerTimeMs: number,
): ResultLevel {
  if (!round.correct) return "bad"
  return (round.elapsed_ms ?? 0) <= answerTimeMs / 2 ? "good" : "mid"
}
