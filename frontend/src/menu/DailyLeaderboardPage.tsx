import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useParams, useSearchParams } from "react-router-dom"

import { getDailyLeaderboard } from "../api/daily"
import type { DailyLeaderboardOut } from "../api/types/leaderboard"
import { GAME_CATALOG } from "../games/catalog"
import { CycleNav } from "../games/shared/CycleNav"
import { DAILY_CATEGORY, useLeaderboardNav } from "./leaderboardNav"
import { DailyAnswer } from "./DailyAnswer"
import { LeaderboardBoard } from "./LeaderboardBoard"
import { LeaderboardLayout } from "./LeaderboardLayout"
import { LeaderboardError, LeaderboardSkeleton } from "./LeaderboardStates"
import { useGoBack } from "../useGoBack"
import { formatIsoDate } from "../format"

function toLocalIso(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return toLocalIso(d)
}

// /daily/:gameType/:mode/leaderboard. Same page as menu/LeaderboardPage.tsx with a [‹] date [›] row
// instead of the all/weekly/daily SegmentedControl - a daily leaderboard is scoped to one specific
// day's challenge, not a rolling window. Its right arrow disables once at today, since there's
// nothing to navigate to yet.
export function DailyLeaderboardPage() {
  const { t, i18n } = useTranslation()
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const goBack = useGoBack(`/daily/${gameType}/${mode}`)
  const [searchParams, setSearchParams] = useSearchParams()
  // No ?date means "today" - and only the server knows which day that is (its daily reset follows
  // its own zone, not the browser's), so the request leaves it out and the response says which day
  // it answered for.
  const urlDate = searchParams.get("date")
  const [board, setBoard] = useState<DailyLeaderboardOut | null>(null)
  // The last failure (null when the current load hasn't failed) - its own state rather than part
  // of `board`, since date navigation keeps reading the last good board while a new one loads.
  const [loadError, setLoadError] = useState<{ cause: unknown } | null>(null)
  // Bumped by the error state's retry, re-running the fetch below for the same day.
  const [attempt, setAttempt] = useState(0)

  const game = GAME_CATALOG.find((g) => g.gameType === gameType)
  const catalogMode = game?.modes.find((m) => m.mode === mode)
  // The chosen day rides along when cycling to another daily board (or back into the daily
  // category from a normal one), so you keep comparing the same date across games.
  const nav = useLeaderboardNav(
    DAILY_CATEGORY,
    gameType ?? "",
    mode ?? "",
    urlDate ? `?date=${urlDate}` : "",
  )

  useEffect(() => {
    if (!gameType || !mode) return
    let cancelled = false
    setBoard(null)
    setLoadError(null)
    getDailyLeaderboard(gameType, mode, urlDate ?? undefined)
      .then((response) => {
        if (!cancelled) setBoard(response)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError({ cause })
      })
    return () => {
      cancelled = true
    }
  }, [gameType, mode, urlDate, attempt])

  if (!catalogMode || !game || !gameType || !mode) return <Navigate to="/" replace />

  const date = board?.date ?? urlDate
  // Until the response says otherwise, a board with no ?date is today's.
  const isToday = board ? board.date >= board.today : urlDate === null

  // Back to today drops the param instead of spelling out the date, so the URL keeps meaning
  // "whatever today is" (and today's board keeps its streaks).
  function goTo(target: string) {
    if (board && target >= board.today) {
      setSearchParams({})
    } else {
      setSearchParams({ date: target })
    }
  }

  return (
    <LeaderboardLayout
      onBack={goBack}
      nav={nav}
      gameTitle={t(game.gameTitleKey)}
      modeTitle={t(catalogMode.modeTitleKey)}
      filter={
        <CycleNav
          prevLabel={t("daily.leaderboard.previousDay")}
          nextLabel={t("daily.leaderboard.nextDay")}
          onPrev={() => date && goTo(shiftDate(date, -1))}
          onNext={() => date && goTo(shiftDate(date, 1))}
          prevDisabled={!date}
          nextDisabled={isToday || !board}
        >
          <span className="font-mono text-sm font-semibold text-ink">
            {date ? formatIsoDate(date, i18n.language) : "\u00a0"}
          </span>
        </CycleNav>
      }
    >
      {loadError ? (
        <LeaderboardError error={loadError.cause} onRetry={() => setAttempt((n) => n + 1)} />
      ) : board === null ? (
        <LeaderboardSkeleton />
      ) : (
        <>
          {board.answer && <DailyAnswer answer={board.answer} />}
          <LeaderboardBoard
            entries={board.entries}
            gameHref={(gameId) => `/${gameType}/${mode}/game/${gameId}/rounds`}
          />
          {board.entries.length > 0 && board.entries.every((entry) => entry.game_id === null) && (
            <p className="mt-3 px-3 text-center text-xs text-muted">
              {t("daily.leaderboard.gamesLocked")}
            </p>
          )}
        </>
      )}
    </LeaderboardLayout>
  )
}
