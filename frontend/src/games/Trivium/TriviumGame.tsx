import { useCallback, useEffect, useEffectEvent, useReducer } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { assetThumbnailUrl, personThumbnailUrl, playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { PersonRef, TriviumPlayRoundIn, TriviumRoundOut } from "../../api/types/trivium"
import type { GameComponentProps } from "../catalog"
import { ErrorScreen, SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { RevealResultCard } from "../shared/RevealResultCard"
import { DEFAULT_ANSWER_TIME_SECONDS, answerLevel } from "./answerLevel"
import { RoundBadge } from "../shared/RoundBadge"
import { ScoreBadge } from "../shared/ScoreBadge"
import { FixedLengthSummary } from "./FixedLengthSummary"
import { useQueuedThumbnail } from "../shared/thumbnailQueue"
import { useRoundGame } from "../shared/useRoundGame"
import {
  FACE_ONLY_ALTERNATIVE_KINDS,
  PERSON_ALTERNATIVE_KINDS,
  QUESTION_TEXT_KEYS,
  formatAlternative,
  questionName,
  questionSegments,
} from "./questionText"
import { TriviumBoard } from "./TriviumBoard"
import type { TriviumBoardMedia } from "./TriviumBoard"
import type { TriviumOptionState } from "./TriviumOption"
import { TriviumOption } from "./TriviumOption"
import { TriviumTimerBar } from "./TriviumTimerBar"
import { INITIAL_TRIVIUM_REVEAL, triviumRevealReducer } from "./triviumRevealReducer"
import { useGoBack } from "../../useGoBack"

const GAME_TYPE = GameType.Trivium

// How long the fully-revealed question sits alone before the alternatives slide up.
const QUESTION_HOLD_MS = 3000
// Reveal speed - ms per revealed word.
const WORD_REVEAL_MS = 90
const REVEAL_HOLD_MS = 1500

function isTriviumRound(round: RoundOut): round is TriviumRoundOut {
  return round.game_type === GameType.Trivium
}

export function TriviumGame({ daily = false }: GameComponentProps) {
  const { t, i18n } = useTranslation()
  const backToMenu = useGoBack("/")

  // GameRoute only renders this component for a mode that resolved in the catalog; the Birthday
  // fallback is just a defensive default (same convention as MoreOrLess's modeConfigFor).
  const { mode = Mode.Birthday } = useParams<{ mode: string }>()

  // See triviumRevealReducer.ts for the sequence these fields track.
  const [reveal, dispatchReveal] = useReducer(triviumRevealReducer, INITIAL_TRIVIUM_REVEAL)
  const {
    stage: revealStage,
    revealedWordCount,
    holdElapsed,
    alternativesShownAt,
    assetPhotoReady,
    pendingIndex,
  } = reveal
  const setAssetPhotoReady = useCallback(
    (ready: boolean) => dispatchReveal({ type: "assetReadyChanged", ready }),
    [],
  )

  const {
    screen,
    busy,
    game,
    round,
    phase,
    revealed,
    hasCurrentGame,
    startGame,
    resumeGame,
    submitGuess,
    backToIdle,
    newRecord,
    failure,
  } = useRoundGame<TriviumRoundOut, TriviumPlayRoundIn>({
    gameType: GAME_TYPE,
    mode,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound: isTriviumRound,
    playRound: (gameId, roundId, guess) => playRound(gameId, roundId, guess),
    onNewRound: () => dispatchReveal({ type: "newRound" }),
    roundPhotoUrls: ({ media }) =>
      media.kind === "asset" && media.asset_id ? [assetThumbnailUrl(media.asset_id)] : [],
    daily,
  })

  const answerTimeMs = (game?.config.answer_time_seconds ?? DEFAULT_ANSWER_TIME_SECONDS) * 1000

  // The round's media, if any - "person_thumbnail" (birthday_year/photos_together's subject face)
  // or "asset" (location_country/location_city's photo). Queried through the same dedup/
  // concurrency queue every other thumbnail in the app goes through, not a plain <img src> - see
  // thumbnailQueue.ts.
  const personThumbnailSrc =
    round?.media.kind === "person_thumbnail" && round.media.person_id
      ? personThumbnailUrl(round.media.person_id)
      : null
  const personThumbnail = useQueuedThumbnail(personThumbnailSrc)
  // assetPhotoReady itself is declared up with the other reveal-sequence state (see its own
  // comment there) - only its src is computed here, alongside personThumbnailSrc.
  const assetPhotoSrc =
    round?.media.kind === "asset" && round.media.asset_id
      ? assetThumbnailUrl(round.media.asset_id)
      : null
  // "Fully loaded" per round: no media to wait on, or whichever kind this round has has either
  // resolved or given up (a failed load still counts as loaded - the placeholder it falls back to
  // needs no further waiting), it just shouldn't hold up the round forever.
  const mediaLoaded =
    (personThumbnailSrc === null || personThumbnail.url !== null || personThumbnail.failed) &&
    (assetPhotoSrc === null || assetPhotoReady)

  // The 4 alternatives' own photos, for photos_total_assets/photos_together (every other kind has
  // none, so this is 4 nulls - useQueuedThumbnail(null) is a no-op). Computed here (not down by
  // the render) and subscribed via a fixed 4 calls - not a variable-length
  // loop, which Hooks can't do - so these start loading in the background as early as the round
  // itself is known, giving them the whole revealing+holding stretch to resolve instead of only
  // starting once the alternatives are about to appear.
  const hasPersonAlternatives = !!round && PERSON_ALTERNATIVE_KINDS.has(round.question_kind)
  const alternativePhotoUrls: (string | null)[] = hasPersonAlternatives
    ? (round?.alternatives ?? []).map((alt) => personThumbnailUrl((alt as PersonRef).person_id))
    : [null, null, null, null]
  const altThumb0 = useQueuedThumbnail(alternativePhotoUrls[0] ?? null)
  const altThumb1 = useQueuedThumbnail(alternativePhotoUrls[1] ?? null)
  const altThumb2 = useQueuedThumbnail(alternativePhotoUrls[2] ?? null)
  const altThumb3 = useQueuedThumbnail(alternativePhotoUrls[3] ?? null)
  const alternativesMediaLoaded =
    !hasPersonAlternatives ||
    [altThumb0, altThumb1, altThumb2, altThumb3].every(
      (thumb) => thumb.url !== null || thumb.failed,
    )

  const questionTextKey = round ? QUESTION_TEXT_KEYS[round.question_kind] : undefined
  const params = round?.params
  const questionText =
    questionTextKey && params ? t(questionTextKey, { name: questionName(params) }) : ""
  const questionWords = questionText ? questionSegments(questionText) : []

  // Reveals one more word at a time, then hands off to "holding" once every word is visible. Each
  // round starts from the reducer's "newRound" (useRoundGame's onNewRound, in the same batch as the
  // round itself), and waits on mediaLoaded so the words don't fade in over a blank/placeholder
  // face before the thumbnail is actually in.
  useEffect(() => {
    if (revealStage !== "revealing" || !mediaLoaded) return
    if (revealedWordCount >= questionWords.length) {
      dispatchReveal({ type: "questionRevealed" })
      return
    }
    const timer = setTimeout(() => dispatchReveal({ type: "wordRevealed" }), WORD_REVEAL_MS)
    return () => clearTimeout(timer)
  }, [revealStage, revealedWordCount, questionWords.length, mediaLoaded])

  // QUESTION_HOLD_MS after the question finishes typing, marks the hold as elapsed - doesn't
  // slide the alternatives up itself, since they also need every alternative's photo (if any) to
  // have loaded by then (see the effect below). In the common case the photos are already long
  // done loading (they started as soon as the round was known, back at alternativePhotoUrls
  // above) so this timer is what actually determines the pacing; it only holds things up on a
  // slow connection.
  useEffect(() => {
    if (revealStage !== "holding") return
    const timer = setTimeout(() => dispatchReveal({ type: "holdElapsed" }), QUESTION_HOLD_MS)
    return () => clearTimeout(timer)
  }, [revealStage])

  // Slides the alternatives up (see the render below) and starts the answer timer, once both the
  // hold has elapsed and every alternative's own photo has loaded: nothing about a round should
  // still be loading once the countdown starts.
  useEffect(() => {
    if (revealStage !== "holding" || !holdElapsed || !alternativesMediaLoaded) return
    dispatchReveal({ type: "alternativesShown", at: performance.now() })
  }, [revealStage, holdElapsed, alternativesMediaLoaded])

  // Auto-submits a null-alternative guess when the answer window runs out - not answering in time
  // is a loss, not a free pass, so the frontend has to send something rather than just sitting
  // there (see api/types/trivium.ts's TriviumPlayRoundIn). Cancels itself the instant phase leaves
  // "guessing" (a real guess was submitted), which is what keeps a manual click and this timeout
  // from ever racing each other. The bar itself is a CSS animation (TriviumTimerBar.tsx), not
  // state - a per-frame state update re-rendered this whole screen 60 times a second.
  const timerRunning =
    revealStage === "alternatives" && phase === "guessing" && alternativesShownAt !== null
  const submitTimeout = useEffectEvent(() => {
    submitGuess({ alternative: null, elapsed_ms: answerTimeMs })
  })
  useEffect(() => {
    if (!timerRunning || alternativesShownAt === null) return
    const remaining = Math.max(0, answerTimeMs - (performance.now() - alternativesShownAt))
    const timer = setTimeout(() => submitTimeout(), remaining)
    return () => clearTimeout(timer)
  }, [timerRunning, alternativesShownAt, answerTimeMs])

  function handlePick(index: number) {
    if (revealStage !== "alternatives" || phase !== "guessing" || alternativesShownAt === null)
      return
    const elapsed = Math.min(answerTimeMs, Math.round(performance.now() - alternativesShownAt))
    dispatchReveal({ type: "picked", index })
    submitGuess({ alternative: index, elapsed_ms: elapsed })
  }

  if (screen !== "playing" || (daily && hasCurrentGame === null)) {
    return (
      <SessionScreens
        session={{
          screen,
          busy,
          hasCurrentGame,
          startGame,
          resumeGame,
          backToIdle,
          newRecord,
          failure,
        }}
        daily={daily}
        description={t("trivium.start.description")}
        score={game?.score ?? 0}
        gameId={game?.id}
        finishedChildren={
          game?.config.max_rounds ? <FixedLengthSummary gameId={game.id} /> : undefined
        }
      />
    )
  }

  if (!game || !round) return null

  // questionTextKey/params are computed above (before the early returns, since the typewriter
  // effects need them too) - a missing one here means an unrecognized question_kind, the same
  // "unexpected shape from the backend" case every other game bails to the error screen for.
  if (!questionTextKey || !params) {
    return <ErrorScreen onRetry={backToIdle} onBack={backToMenu} busy={busy} />
  }

  const alternativeLabels = round.alternatives.map((alt) =>
    formatAlternative(round.question_kind, alt, i18n.language),
  )
  // hasPersonAlternatives/alternativePhotoUrls are computed further up (alongside the
  // useQueuedThumbnail calls that need them called unconditionally) - only photos_total_assets/
  // photos_together's alternatives have their own photo, so every other kind gets `undefined`
  // here, which is what tells TriviumOption to render the plain text button instead.
  const optionPhotoUrls: (string | undefined)[] = hasPersonAlternatives
    ? alternativePhotoUrls.map((url) => url ?? undefined) // never actually null in this branch
    : [undefined, undefined, undefined, undefined]

  // Whether the alternatives are up and answerable - drives both the slide and everything that
  // must not be reachable while they're off-screen (see the block itself, below).
  const alternativesUp = revealStage === "alternatives"

  const optionState = (index: number): TriviumOptionState => {
    if (phase === "submitting") return index === pendingIndex ? "pending" : "muted"
    if (!revealed) return "idle"
    if (index === round.correct_index) return "correct"
    if (round.guess !== null && index === round.guess) return "wrong"
    return "muted"
  }

  const resultKey = round.correct
    ? "trivium.result.correct"
    : round.guess === null
      ? "trivium.result.timeout"
      : "trivium.result.wrong"

  return (
    <TriviumBoard
      media={boardMedia(round.id, personThumbnailSrc, assetPhotoSrc, setAssetPhotoReady)}
      questionWords={questionWords}
      revealedWordCount={revealedWordCount}
      hasPersonAlternatives={hasPersonAlternatives}
      alternativesUp={alternativesUp}
      aboveAlternatives={
        <TriviumTimerBar key={round.id} durationMs={answerTimeMs} running={timerRunning} />
      }
      overlay={
        <>
          <GuardedBackButton onExit={backToIdle} />
          <ScoreBadge label={t("common.score")} score={game.score} />
          {!!game.config.max_rounds && (
            <RoundBadge
              label={t("common.roundOf", {
                current: round.round_index,
                total: game.config.max_rounds,
              })}
            />
          )}
          {/* Top-right, just below ScoreBadge - same floating reveal card Geoguessr/Dateguessr/
              Timeline use. */}
          {revealed && round.score_delta !== null && (
            <RevealResultCard
              positionClassName="top-[calc(70px_+_env(safe-area-inset-top))] edge-right md:top-[calc(6rem_+_env(safe-area-inset-top))]"
              scoreDelta={round.score_delta}
              level={answerLevel(round, answerTimeMs)}
              subtitle={t(resultKey)}
            />
          )}
        </>
      }
      alternatives={alternativeLabels.map((label, index) => (
        <TriviumOption
          key={index}
          state={optionState(index)}
          // Not only while answering is closed: through revealing/holding the phase is already
          // "guessing", and these would otherwise be Tab-focusable while slid off-screen.
          disabled={!alternativesUp || phase !== "guessing"}
          onClick={() => handlePick(index)}
          photoUrl={optionPhotoUrls[index]}
          hideCaption={FACE_ONLY_ALTERNATIVE_KINDS.has(round.question_kind)}
        >
          {label}
        </TriviumOption>
      ))}
    />
  )
}

function boardMedia(
  roundId: string,
  personSrc: string | null,
  assetSrc: string | null,
  onAssetReadyChange: (ready: boolean) => void,
): TriviumBoardMedia {
  if (assetSrc) return { kind: "asset", roundId, src: assetSrc, onReadyChange: onAssetReadyChange }
  if (personSrc) return { kind: "person", src: personSrc }
  return { kind: "none" }
}
