import { useTranslation } from "react-i18next"

import { apiErrorMessage } from "../api/errors"

const SKELETON_ROWS = 5

// Placeholder rows shown inside a leaderboard's card while its entries load - same shape as a real
// row (rank, avatar, name, score), so nothing shifts when the data lands. Shared by
// LeaderboardPage and DailyLeaderboardPage, which render the same row.
export function LeaderboardSkeleton() {
  return (
    <ol className="flex animate-pulse flex-col gap-1" aria-hidden="true">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <li key={i} className="flex items-center gap-3 rounded-2xl px-3 py-2">
          <div className="h-4 w-6 flex-none rounded bg-line-soft" />
          <div className="h-10 w-10 flex-none rounded-full bg-line-soft md:h-14 md:w-14" />
          <div className="h-4 flex-1 rounded bg-line-soft" />
          <div className="h-4 w-10 flex-none rounded bg-line-soft" />
        </li>
      ))}
    </ol>
  )
}

// A failed load, shown as such instead of as an empty board.
export function LeaderboardError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="py-6 text-center text-sm text-body">
      <p>{apiErrorMessage(error) ?? t("common.error.message")}</p>
      <button type="button" onClick={onRetry} className="mt-2 font-semibold text-primary underline">
        {t("common.error.retry")}
      </button>
    </div>
  )
}
