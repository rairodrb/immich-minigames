import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useParams } from "react-router-dom"

import { getLeaderboard } from "../api/games"
import type { LeaderboardEntryOut, LeaderboardWindow } from "../api/types/leaderboard"
import { GAME_CATALOG } from "../games/catalog"
import { SegmentedControl } from "../games/shared/SegmentedControl"
import { LeaderboardBoard } from "./LeaderboardBoard"
import { LeaderboardLayout } from "./LeaderboardLayout"
import { LeaderboardError, LeaderboardSkeleton } from "./LeaderboardStates"
import { useLeaderboardNav } from "./leaderboardNav"
import { useGoBack } from "../useGoBack"

type LoadState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; entries: LeaderboardEntryOut[] }

// Top 15 per (gameType, mode), reached from that mode's idle/finished screens
// (see games/shared/GameScreens.tsx). Every other board in the
// app, daily ones included, is reachable from here - see menu/leaderboardNav.ts.
export function LeaderboardPage() {
  const { t } = useTranslation()
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const goBack = useGoBack(`/${gameType}/${mode}`)
  const [window_, setWindow] = useState<LeaderboardWindow>("all")
  const [state, setState] = useState<LoadState>({ status: "loading" })
  // Bumped by the error state's retry, re-running the fetch below for the same board.
  const [attempt, setAttempt] = useState(0)

  const game = GAME_CATALOG.find((g) => g.gameType === gameType)
  const catalogMode = game?.modes.find((m) => m.mode === mode)
  // The category here is the game itself, so its own gameType is the category id.
  const nav = useLeaderboardNav(gameType ?? "", gameType ?? "", mode ?? "")

  useEffect(() => {
    if (!gameType || !mode) return
    let cancelled = false
    setState({ status: "loading" })
    getLeaderboard(gameType, mode, window_)
      .then(({ entries }) => {
        if (!cancelled) setState({ status: "ready", entries })
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: "error", error })
      })
    return () => {
      cancelled = true
    }
  }, [gameType, mode, window_, attempt])

  if (!catalogMode || !game || !gameType || !mode) return <Navigate to="/" replace />

  const windowOptions: { value: LeaderboardWindow; label: string }[] = [
    { value: "all", label: t("leaderboard.window.all") },
    { value: "weekly", label: t("leaderboard.window.weekly") },
    { value: "daily", label: t("leaderboard.window.daily") },
  ]

  return (
    <LeaderboardLayout
      onBack={goBack}
      nav={nav}
      gameTitle={t(game.gameTitleKey)}
      modeTitle={t(catalogMode.modeTitleKey)}
      filter={<SegmentedControl options={windowOptions} value={window_} onChange={setWindow} />}
    >
      {state.status === "loading" ? (
        <LeaderboardSkeleton />
      ) : state.status === "error" ? (
        <LeaderboardError error={state.error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <LeaderboardBoard entries={state.entries} />
      )}
    </LeaderboardLayout>
  )
}
