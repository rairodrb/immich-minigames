import { useQuery } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate, useParams } from "react-router-dom"

import type { FailureKind } from "../../api/errors"
import { getGame, getGameRecords } from "../../api/games"
import { queryKeys } from "../../api/queryClient"
import { useCatalogEntry } from "../catalog"
import { BackButton } from "./BackButton"
import { Button } from "./Button"
import { buildDailyShareMessage } from "./dailyShareText"
import { ShareModal } from "./ShareModal"
import { shareNatively } from "./nativeShare"
import { TipBadge } from "./TipBadge"
import { canInstallApp, pickTip } from "./tips"
import { useGoBack } from "../../useGoBack"
import { LoadingScreen } from "./LoadingScreen"

// Every game is rendered under /:gameType/:mode (menu/GameRoute.tsx) or /daily/:gameType/:mode
// (menu/DailyGameRoute.tsx), so these screens read the route directly - for the leaderboard link
// and, through the catalog (useCatalogEntry), for titles, cover and rounds view - instead of every
// game component threading them down as props.
function useLeaderboardHref(): string {
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const { pathname } = useLocation()
  const prefix = pathname.startsWith("/daily/") ? "/daily" : ""
  return `${prefix}/${gameType}/${mode}/leaderboard`
}

// Null unless this mode has a roundsComponent registered (see games/catalog.ts's CatalogMode) and a
// gameId was passed.
function useRoundsHref(gameId: string | undefined): string | null {
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const entry = useCatalogEntry()
  if (!gameId || !entry?.mode.roundsComponent || !gameType || !mode) return null
  return `/${gameType}/${mode}/game/${gameId}/rounds`
}

// The idle / error / finished full-screen states are identical across every game (only the title
// and start-description differ), so they live here instead of being copy-pasted into each game
// component. Game-specific strings are passed in already translated; everything else comes from the
// shared `common.*` i18n namespace.

interface IdleScreenProps {
  description: string
  onStart: () => void
  onBack: () => void
  busy: boolean
  // Whether the current player (owner or account) has an unfinished game for this
  // mode. Both optional/default-omitted (undefined behaves like false), so a caller with no
  // resuming wired up simply never shows "Continuar". `null` (still checking) keeps the play
  // buttons disabled: starting a new game abandons the unfinished one, so "Start" can't be
  // clickable before we know whether there is one to lose.
  hasCurrentGame?: boolean | null
  onContinue?: () => void
  // Daily games have no "Nuevo juego" concept (one attempt only) - hides that secondary action
  // even when hasCurrentGame is true, leaving just "Continuar". Every normal game keeps the
  // default (true). Also shows the player's best score for the mode (a daily score isn't
  // comparable to normal play, so dailies have none).
  allowNewGame?: boolean
}

// The player's best score for the route's mode - the same "game-records" query the main menu's
// badges read, so it's usually already cached. Loading it here also means the cache is there for
// useGameSession's markRecordBeaten to compare against when this game ends.
function useBestScore(enabled: boolean): number | undefined {
  const entry = useCatalogEntry()
  const { data } = useQuery({ queryKey: queryKeys.gameRecords, queryFn: getGameRecords, enabled })
  if (!entry) return undefined
  return data?.records.find(
    (r) => r.game_type === entry.game.gameType && r.mode === entry.mode.mode,
  )?.best_score
}

export function IdleScreen({
  description,
  onStart,
  onBack,
  busy,
  hasCurrentGame,
  onContinue,
  allowNewGame = true,
}: IdleScreenProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const leaderboardHref = useLeaderboardHref()
  const entry = useCatalogEntry()
  const coverUrl = entry?.mode.coverUrl
  const canContinue = !!hasCurrentGame && !!onContinue
  const checking = hasCurrentGame === null
  // Which play button started the request `busy` is tracking, so only that one shows the spinner.
  const [clicked, setClicked] = useState<"start" | "continue" | null>(null)
  const bestScore = useBestScore(allowNewGame)
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-app-bg px-6 text-center">
      <BackButton label={t("common.back")} onClick={onBack} />
      {coverUrl && (
        <img src={coverUrl} alt="" className="h-28 w-28 rounded-2xl object-cover shadow-card" />
      )}
      <div>
        <h1 className="text-3xl font-bold text-ink">{entry && t(entry.game.gameTitleKey)}</h1>
        <h2 className="mt-1 text-lg font-semibold text-muted">
          {entry && t(entry.mode.modeTitleKey)}
        </h2>
      </div>
      <p className="max-w-md text-muted">{description}</p>
      {allowNewGame && bestScore !== undefined && (
        <p className="rounded-full bg-badge-bg px-4 py-1.5 text-sm font-semibold text-badge-label">
          {t("common.bestScore", { score: bestScore })}
        </p>
      )}
      <div className="flex flex-col items-stretch gap-3">
        {canContinue && (
          <Button
            variant="primary"
            className="w-56 py-3"
            onClick={() => {
              setClicked("continue")
              onContinue?.()
            }}
            disabled={busy || checking}
            loading={busy && clicked === "continue"}
          >
            {t("common.continueCta")}
          </Button>
        )}
        {(!canContinue || allowNewGame) && (
          <Button
            variant={canContinue ? "secondary" : "primary"}
            className="w-56 py-3"
            onClick={() => {
              setClicked("start")
              onStart()
            }}
            disabled={busy || checking}
            loading={busy && clicked === "start"}
          >
            {t(canContinue ? "common.newGameCta" : "common.startCta")}
          </Button>
        )}
        <Button variant="secondary" className="w-56 py-3" onClick={() => navigate(leaderboardHref)}>
          {t("common.leaderboards")}
        </Button>
      </div>
    </div>
  )
}

interface ErrorScreenProps {
  onRetry: () => void
  onBack: () => void
  busy: boolean
  // Why it failed, when known - picks a more specific message than "something went wrong".
  failure?: FailureKind | null
}

const FAILURE_MESSAGE_KEY: Record<FailureKind, string> = {
  offline: "common.error.offline",
  unreachable: "common.connectionError.message",
  rate_limited: "apiErrors.rate_limited",
  server: "common.error.message",
}

export function ErrorScreen({ onRetry, onBack, busy, failure }: ErrorScreenProps) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-app-bg px-6 text-center">
      <BackButton label={t("common.back")} onClick={onBack} />
      <p className="max-w-md text-body">
        {t(failure ? FAILURE_MESSAGE_KEY[failure] : "common.error.message")}
      </p>
      <Button variant="primary" className="px-6 py-3" onClick={onRetry} disabled={busy}>
        {t("common.error.retry")}
      </Button>
    </div>
  )
}

interface FinishedScreenProps {
  score: number
  onPlayAgain: () => void
  onBack: () => void
  busy: boolean
  // Overrides the default "common.finished.title" heading - e.g. Immichdle's won/lost-specific
  // copy. Left unset for every other game, which shares the plain generic title.
  title?: string
  // Extra content shown between the title and the score line - e.g. Immichdle's revealed target
  // person (face + name). Undefined for every other game.
  children?: ReactNode
  // The just-finished game's id - shows a "Ver rondas" button when present and the mode registers
  // a roundsComponent (see useRoundsHref above), and is what a daily's "Compartir" shares.
  gameId?: string
  // A daily: no replay (one attempt only), and a "Compartir" button instead.
  daily?: boolean
  // This game beat the player's previous best for the mode.
  newRecord?: boolean
}

export function FinishedScreen({
  score,
  onPlayAgain,
  onBack,
  busy,
  title,
  children,
  gameId,
  daily = false,
  newRecord = false,
}: FinishedScreenProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const leaderboardHref = useLeaderboardHref()
  const roundsHref = useRoundsHref(gameId)
  const entry = useCatalogEntry()
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const canShare = daily && !!gameId
  const [shareBusy, setShareBusy] = useState(false)
  const [shareText, setShareText] = useState<string | null>(null)
  const [shareError, setShareError] = useState(false)
  // Rolled once, when the finished screen mounts (lazy initializer) - re-rolling on every render
  // would make the tip flicker in and out as the share request flips `shareBusy`.
  const [tipKey] = useState(() =>
    pickTip({
      hasRoundsView: !!roundsHref,
      isDaily: canShare,
      canInstall: canInstallApp(),
    }),
  )

  async function handleShare() {
    if (!canShare || !gameId) return
    setShareBusy(true)
    setShareError(false)
    try {
      const g = await getGame(gameId)
      const link = `${window.location.origin}/daily/${gameType}/${mode}`
      const gameTitle = entry ? t(entry.game.gameTitleKey) : ""
      const modeTitle = entry ? t(entry.mode.modeTitleKey) : ""
      const text = buildDailyShareMessage(t, g, gameTitle, modeTitle, link)
      if (!(await shareNatively(text))) setShareText(text)
    } catch {
      setShareError(true)
    } finally {
      setShareBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-app-bg px-6 text-center">
      <BackButton label={t("common.back")} onClick={onBack} />
      <h1 className="text-3xl font-bold text-ink">{title ?? t("common.finished.title")}</h1>
      {children}
      <p className="text-xl text-muted">{t("common.finished.finalScore", { score })}</p>
      {newRecord && (
        <p className="rounded-full bg-badge-bg px-4 py-1.5 text-sm font-bold text-badge-value">
          {t("common.finished.newRecord")}
        </p>
      )}
      <div className="flex flex-col items-stretch gap-3">
        {!daily && (
          <Button
            variant="primary"
            className="w-56 py-3"
            onClick={onPlayAgain}
            disabled={busy}
            loading={busy}
          >
            {t("common.playAgain")}
          </Button>
        )}
        {canShare && (
          <Button variant="primary" className="w-56 py-3" onClick={handleShare} loading={shareBusy}>
            {t("daily.share.button")}
          </Button>
        )}
        {roundsHref && (
          <Button
            variant="secondary"
            className="w-56 py-3"
            // Threads whether this game was reached via /daily/... through router state, so
            // RoundsPage.tsx's back button can return to the right screen - there's a single
            // rounds route for both daily and non-daily games, so this can't be told apart from
            // the URL alone once we're already on it.
            onClick={() =>
              navigate(roundsHref, { state: { daily: pathname.startsWith("/daily/") } })
            }
          >
            {t("common.viewRounds")}
          </Button>
        )}
        <Button variant="secondary" className="w-56 py-3" onClick={() => navigate(leaderboardHref)}>
          {t("common.leaderboards")}
        </Button>
      </div>
      {tipKey && <TipBadge tipKey={tipKey} />}
      {shareError && (
        <p className="text-sm font-semibold text-rose-600">{t("daily.share.buildError")}</p>
      )}
      {shareText && <ShareModal text={shareText} onClose={() => setShareText(null)} />}
    </div>
  )
}

// What SessionScreens needs from useGameSession/useRoundGame - every game spreads its hook's
// result straight in.
interface SessionState {
  screen: "idle" | "playing" | "finished" | "error"
  busy: boolean
  hasCurrentGame: boolean | null
  startGame: () => void
  resumeGame: () => void
  backToIdle: () => void
  newRecord: boolean
  failure: FailureKind | null
}

interface SessionScreensProps {
  session: SessionState
  daily: boolean
  // The idle screen's start description.
  description: string
  score: number
  gameId?: string
  finishedTitle?: string
  finishedChildren?: ReactNode
}

// Every screen of a game that isn't the game itself: the blank beat while a daily's "already
// played today?" check is in flight, then idle / error / finished. A game renders this whenever
// it isn't playing:
//   if (screen !== "playing" || (daily && hasCurrentGame === null)) return <SessionScreens ... />
export function SessionScreens({
  session,
  daily,
  description,
  score,
  gameId,
  finishedTitle,
  finishedChildren,
}: SessionScreensProps) {
  const backToMenu = useGoBack("/")
  const { screen, busy, hasCurrentGame, startGame, resumeGame, backToIdle, newRecord, failure } =
    session

  // hasCurrentGame stays null until the daily status check resolves - this avoids a beat of the
  // idle/start screen before the screen flips to "finished".
  if (daily && hasCurrentGame === null) return <LoadingScreen />

  if (screen === "error")
    return <ErrorScreen onRetry={backToIdle} onBack={backToMenu} busy={busy} failure={failure} />

  if (screen === "finished") {
    return (
      <FinishedScreen
        score={score}
        onPlayAgain={startGame}
        onBack={backToMenu}
        busy={busy}
        title={finishedTitle}
        gameId={gameId}
        daily={daily}
        newRecord={newRecord}
      >
        {finishedChildren}
      </FinishedScreen>
    )
  }

  return (
    <IdleScreen
      description={description}
      onStart={startGame}
      onBack={backToMenu}
      busy={busy}
      hasCurrentGame={hasCurrentGame}
      onContinue={resumeGame}
      allowNewGame={!daily}
    />
  )
}
