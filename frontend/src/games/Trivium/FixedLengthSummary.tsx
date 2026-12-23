import { useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { getGame } from "../../api/games"
import { fixedLengthResult } from "./correctCount"

// "7/10 correct" on a fixed-length game's finished screen. Reads the whole game back: the live state
// only holds the current round, and a resumed game or a daily already played never had the rest.
// Keeps its line's height while loading, and simply stays empty if the request fails.
export function FixedLengthSummary({ gameId }: { gameId: string }) {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: ["finished-game", gameId],
    queryFn: () => getGame(gameId),
  })
  const result = data ? fixedLengthResult(data) : null
  return (
    <p className="min-h-7 text-xl font-semibold text-body">
      {result && t("trivium.result.correctCount", result)}
    </p>
  )
}
