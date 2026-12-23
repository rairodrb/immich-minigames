import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useParams, useSearchParams } from "react-router-dom"

import { getDailyLeaderboard } from "../api/daily"
import { personThumbnailUrl } from "../api/games"
import type { DailyLeaderboardOut } from "../api/types/leaderboard"
import { useAuth } from "../auth/useAuth"
import { GAME_CATALOG } from "../games/catalog"
import { BackButton } from "../games/shared/BackButton"
import { CycleNav } from "../games/shared/CycleNav"
import { PersonAvatar } from "../games/shared/PersonAvatar"
import { DAILY_CATEGORY, useLeaderboardNav } from "./leaderboardNav"
import { LeaderboardError, LeaderboardSkeleton } from "./LeaderboardStates"
import { LeaderboardTitleNav } from "./LeaderboardTitleNav"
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

// /daily/:gameType/:mode/leaderboard. Close variant of menu/LeaderboardPage.tsx
// (same entry-list/row shape, same [‹] game [›] / [‹] mode [›] header) with an extra [‹] date [›]
// row instead of the all/weekly/daily SegmentedControl - a daily leaderboard is scoped to one
// specific day's challenge, not a rolling window. Its right arrow disables once past today, since
// there's nothing to navigate to yet; the two header rings above it wrap around instead.
export function DailyLeaderboardPage() {
  const { t, i18n } = useTranslation()
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const goBack = useGoBack(`/daily/${gameType}/${mode}`)
  const { user } = useAuth()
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
  const entries = board?.entries ?? null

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
    <div className="flex min-h-page flex-col items-center gap-6 bg-app-bg px-6 py-10">
      <BackButton label={t("common.back")} onClick={goBack} />

      <div className="mt-14 w-full max-w-xs md:mt-0">
        <h1 className="text-center text-3xl font-bold text-ink">{t("leaderboard.title")}</h1>
        <LeaderboardTitleNav
          nav={nav}
          gameTitle={t(game.gameTitleKey)}
          modeTitle={t(catalogMode.modeTitleKey)}
        />
      </div>

      <div className="w-full max-w-xs">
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
      </div>

      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-4 shadow-card">
        {loadError ? (
          <LeaderboardError error={loadError.cause} onRetry={() => setAttempt((n) => n + 1)} />
        ) : entries === null ? (
          <LeaderboardSkeleton />
        ) : entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t("leaderboard.empty")}</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {entries.map((entry) => (
              <li
                key={entry.rank}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${
                  user && entry.username === user.username ? "bg-primary/10" : ""
                }`}
              >
                <span className="w-6 flex-none text-center font-bold text-muted">{entry.rank}</span>
                <PersonAvatar
                  src={entry.skin_person_id ? personThumbnailUrl(entry.skin_person_id) : null}
                  alt=""
                />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                  {entry.username ?? t("common.deletedAccount")}
                </span>
                {/* Only on today's board: a streak is "consecutive days up to *now*", so showing
                    one next to a past date would read as that date's streak - which the backend
                    deliberately no longer computes (it sends null there). */}
                {isToday && entry.streak !== null && (
                  <span
                    className="flex flex-none items-center gap-0.5 rounded-full bg-badge-bg px-2 py-1.5 font-mono text-xs leading-none font-bold text-badge-value"
                    title={t("daily.leaderboard.streak", { count: entry.streak })}
                  >
                    🔥{entry.streak}
                  </span>
                )}
                <span className="flex-none font-mono font-bold text-ink">{entry.best_score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
