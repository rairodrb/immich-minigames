// How good a round's result was, for coloring its result card and the daily share text's emojis.
export type ResultLevel = "good" | "mid" | "bad"

// Mirrors MAX_SCORE in backend/src/games/geoguessr/round.py and games/dateguessr/round.py (both
// 5000) - only a fallback, the real value comes in the game's own config.max_score.
export const DEFAULT_MAX_SCORE = 5000

// For games scored by closeness (Geoguessr, Dateguessr).
export function scoreLevel(scoreDelta: number, maxScore: number = DEFAULT_MAX_SCORE): ResultLevel {
  const pct = maxScore > 0 ? scoreDelta / maxScore : 0
  if (pct >= 0.8) return "good"
  if (pct >= 0.4) return "mid"
  return "bad"
}
