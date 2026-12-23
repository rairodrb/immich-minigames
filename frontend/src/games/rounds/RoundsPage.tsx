import { Suspense, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom"

import { getGame } from "../../api/games"
import type { GameOut } from "../../api/types/common"
import { findCatalogMode, GAME_CATALOG } from "../catalog"
import { Button } from "../shared/Button"
import { DailyPlayerPicker } from "./DailyPlayerPicker"
import { RoundsShell } from "./RoundsShell"
import { useGoBack } from "../../useGoBack"
import { LoadingScreen } from "../shared/LoadingScreen"

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; game: GameOut }

// Loads a finished game - the player's own, or someone else's of a daily they both finished - and
// hands it to that mode's roundsComponent -
// modeled directly on menu/LeaderboardPage.tsx (params -> catalog lookup -> fetch -> render).
export function RoundsPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  // GameScreens.tsx's "Ver rondas" button threads whether this game was reached via /daily/...
  // through router state (a single route serves both, so it can't be read off the URL here) - a
  // direct visit/reload of this URL (no state) falls back to the non-daily game.
  const cameFromDaily = (location.state as { daily?: boolean } | null)?.daily === true
  const { gameType, mode, gameId } = useParams<{ gameType: string; mode: string; gameId: string }>()
  const onBack = useGoBack(cameFromDaily ? `/daily/${gameType}/${mode}` : `/${gameType}/${mode}`)
  const catalogMode = gameType && mode ? findCatalogMode(gameType, mode) : undefined
  const catalogGame = GAME_CATALOG.find((g) => g.gameType === gameType)
  const [state, setState] = useState<LoadState>({ status: "loading" })

  useEffect(() => {
    if (!gameId) return
    let cancelled = false
    // Switching to another player's game keeps the one on screen until the new one arrives, so the
    // review stays on the round being compared instead of starting over.
    setState((prev) => (prev.status === "ready" ? prev : { status: "loading" }))
    getGame(gameId)
      .then((game) => {
        if (!cancelled) setState({ status: "ready", game })
      })
      .catch(() => {
        if (!cancelled) setState({ status: "error" })
      })
    return () => {
      cancelled = true
    }
  }, [gameId])

  // An unknown mode, a mode with no roundsComponent registered (shouldn't happen - every mode has
  // one), or a missing gameId all mean there's nothing sensible to render here - bounce to the menu
  // the same way GameRoute does for an unknown (gameType, mode).
  if (
    !catalogMode ||
    !catalogGame ||
    !gameType ||
    !mode ||
    !gameId ||
    !catalogMode.roundsComponent
  ) {
    return <Navigate to="/" replace />
  }

  if (state.status === "loading") {
    return <LoadingScreen />
  }

  if (state.status === "error") {
    // One message for every failure (including 403/404) - a game that's inaccessible or doesn't
    // exist looks the same to the player either way.
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-app-bg px-6 text-center">
        <p className="text-body">{t("common.rounds.notFound")}</p>
        <Button variant="primary" className="px-6 py-3" onClick={onBack}>
          {t("common.back")}
        </Button>
      </div>
    )
  }

  const RoundsComponent = catalogMode.roundsComponent
  const playerPicker = state.game.daily_challenge_date && (
    <DailyPlayerPicker
      gameType={gameType}
      mode={mode}
      date={state.game.daily_challenge_date}
      gameId={gameId}
      onSelect={(id) =>
        navigate(`/${gameType}/${mode}/game/${id}/rounds`, {
          replace: true,
          state: location.state,
        })
      }
    />
  )

  // "Fullscreen" family (Geoguessr/Dateguessr/Who'sThatPerson) owns the whole viewport itself -
  // MapPicker/TimelineRuler/AssetPhoto are fixed full-screen components that don't belong inside
  // RoundsShell's padded scrolling column, and the round stepper needs state
  // that only the component itself holds. RoundsShell is reserved for the "list" family
  // (MoreOrLess, Immichdle).
  if (catalogMode.roundsLayout === "fullscreen") {
    return (
      // catalog.ts's roundsComponent is lazy-loaded - this Suspense covers its chunk download.
      <Suspense fallback={<LoadingScreen />}>
        <RoundsComponent game={state.game} onBack={onBack} />
        {playerPicker}
      </Suspense>
    )
  }

  return (
    <RoundsShell
      gameTitle={t(catalogGame.gameTitleKey)}
      modeTitle={t(catalogMode.modeTitleKey)}
      score={state.game.score}
      onBack={onBack}
    >
      <Suspense fallback={null}>
        <RoundsComponent game={state.game} />
      </Suspense>
      {playerPicker}
    </RoundsShell>
  )
}
