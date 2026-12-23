import type { ResultLevel } from "../shared/resultLevel"

export function facesLevel(correct: number, total: number): ResultLevel {
  if (correct === 0) return "bad"
  return correct === total ? "good" : "mid"
}
