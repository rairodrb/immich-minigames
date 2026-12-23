import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react"
import type { TransitionEvent } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { GameOut, RoundOut } from "../../api/types/common"
import type { MoreOrLessGuess, MoreOrLessRoundOut } from "../../api/types/moreOrLess"
import type { GameComponentProps } from "../catalog"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useGameSession } from "../shared/useGameSession"
import { CandidateCard } from "./CandidateCard"
import { modeConfigFor } from "./modeConfig"
import { INITIAL_MORE_OR_LESS_ROUND, moreOrLessRoundReducer } from "./moreOrLessRoundReducer"
import { PersonCard } from "./PersonCard"

const GAME_TYPE = GameType.MoreOrLess

const REVEAL_HOLD_MS = 1400
const SLIDE_TRANSITION_MS = 450
// How long past the slide's own duration to wait for transitionend before advancing anyway - it
// never fires when the transition doesn't actually run (zero offset, hidden element, transitions
// disabled), and without this fallback the game would never leave the round.
const TRANSITION_END_FALLBACK_MARGIN_MS = 150

// The candidate slides into the reference card's place: sideways where the cards sit side by side
// (desktop), upwards where they're stacked (mobile). Measured from the real layout, so it holds
// whatever the breakpoint or gap.
function slideOffsetToReference(
  card: HTMLElement | null,
  referenceSlot: HTMLElement | null,
): { x: number; y: number } | null {
  if (!card || !referenceSlot) return null
  const from = card.getBoundingClientRect()
  const to = referenceSlot.getBoundingClientRect()
  const dx = to.left - from.left
  const dy = to.top - from.top
  return Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy }
}

// This component only ever creates/plays "more-or-less" games (see GAME_TYPE/MODE above), so a
// mismatched game_type here means the backend returned something unexpected - the error screen
// (via useGameSession's applyGame contract), not a thrown exception - the same type-guard
// convention every other game uses.
function isMoreOrLessRound(round: RoundOut): round is MoreOrLessRoundOut {
  return round.game_type === GameType.MoreOrLess
}

export function MoreOrLessGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()

  const { mode = Mode.PersonAssets } = useParams<{ mode: string }>()
  const config = modeConfigFor(mode)
  const thumbnailUrl = config.thumbnailUrl

  const [game, setGame] = useState<GameOut | null>(null)
  // See moreOrLessRoundReducer.ts for what each field tracks.
  const [roundState, dispatch] = useReducer(moreOrLessRoundReducer, INITIAL_MORE_OR_LESS_ROUND)
  const {
    reference,
    candidate,
    candidatePhase,
    countTarget,
    revealValue,
    revealResult,
    pendingGuess,
    sliding,
    transitionEnabled,
    slideOffset,
  } = roundState
  const slidingCardRef = useRef<HTMLDivElement>(null)
  const referenceSlotRef = useRef<HTMLDivElement>(null)

  // One in-flight ref for guesses - start/resume have their own inside useGameSession.
  const guessInFlightRef = useRef(false)

  // Shared by startGame (fresh GameOut from createGame) and resumeGame (an existing one from
  // getCurrentGame) - both hand off a GameOut whose last round is the current pending one, so
  // nothing here differs between a fresh game and a resumed one.
  function applyGame(g: GameOut): boolean {
    const round = g.rounds.at(-1)
    if (!round || !isMoreOrLessRound(round)) return false
    setGame(g)
    dispatch({
      type: "roundApplied",
      reference: {
        id: round.reference_id,
        name: round.reference_name,
        value: round.reference_value,
      },
      candidate: { id: round.candidate_id, name: round.candidate_name, roundId: round.id },
    })
    return true
  }

  function hydrateFinishedDaily(g: GameOut): boolean {
    setGame(g)
    return true
  }

  const {
    screen,
    setScreen,
    busy,
    hasCurrentGame,
    startGame,
    resumeGame,
    backToIdle,
    newRecord,
    failure,
    markDailyFinished,
    markRecordBeaten,
    fail,
    isCurrent,
    guarded,
  } = useGameSession({ gameType: GAME_TYPE, mode, daily, applyGame, hydrateFinishedDaily })

  function handleCountDone() {
    dispatch({ type: "countDone" })
  }

  // Effect event so the hold timer only re-arms when the reveal itself changes, not on every
  // re-render that happens while it's running.
  const onRevealHoldElapsed = useEffectEvent(() => {
    if (!revealResult) return
    if (revealResult.correct && revealResult.nextRound) {
      dispatch({
        type: "slideStarted",
        offset: slideOffsetToReference(slidingCardRef.current, referenceSlotRef.current),
      })
    } else {
      setScreen("finished")
    }
  })
  useEffect(() => {
    if (candidatePhase !== "revealed" || !revealResult) return
    const timer = setTimeout(() => onRevealHoldElapsed(), REVEAL_HOLD_MS)
    return () => clearTimeout(timer)
  }, [candidatePhase, revealResult])

  useEffect(() => {
    if (transitionEnabled) return
    const raf = requestAnimationFrame(() => dispatch({ type: "transitionReenabled" }))
    return () => cancelAnimationFrame(raf)
  }, [transitionEnabled])

  async function handleGuess(guess: MoreOrLessGuess) {
    if (!game || !candidate || candidatePhase !== "guessing") return
    await guarded(guessInFlightRef, async (token) => {
      // "count" gets an animated count-up on reveal (see handleCountDone above), so it shows
      // an intermediate "counting" phase right away. "date" has no such animation - it stays
      // "guessing" through the request and jumps straight to "revealed" once the answer is known
      // (guessInFlightRef above still blocks a second submit in the meantime).
      dispatch({ type: "guessSubmitted", guess, counting: config.valueKind === "count" })
      try {
        const result = await playRound(game.id, candidate.roundId, { guess })
        if (!isCurrent(token)) return
        if (!isMoreOrLessRound(result.answered_round)) {
          setScreen("error")
          return
        }
        if (result.next_round && !isMoreOrLessRound(result.next_round)) {
          setScreen("error")
          return
        }
        setGame((g) => (g ? { ...g, score: result.score, finished: result.finished } : g))
        if (result.finished) {
          markDailyFinished(game.id, result.score)
          markRecordBeaten(result.score)
        }
        dispatch({
          type: "guessResolved",
          correct: result.correct,
          nextRound: result.next_round,
          value:
            config.valueKind === "count"
              ? { kind: "count", value: result.answered_round.candidate_value as number }
              : { kind: "date", value: result.answered_round.candidate_value as string },
        })
      } catch (err) {
        if (isCurrent(token)) fail(err)
      } finally {
        dispatch({ type: "guessSettled" })
      }
    })
  }

  function finishSlide() {
    dispatch({ type: "slideFinished" })
  }

  function handleSlideEnd(e: TransitionEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || e.propertyName !== "transform") return
    finishSlide()
  }

  const onSlideFallback = useEffectEvent(() => finishSlide())
  useEffect(() => {
    if (!sliding) return
    const timer = setTimeout(
      () => onSlideFallback(),
      SLIDE_TRANSITION_MS + TRANSITION_END_FALLBACK_MARGIN_MS,
    )
    return () => clearTimeout(timer)
  }, [sliding])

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
        description={t(config.descriptionKey)}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !reference || !candidate) return null

  const revealedValue = config.valueKind === "count" ? countTarget : revealValue
  const primaryLabel = t(config.primaryLabelKey)
  const secondaryLabel = t(config.secondaryLabelKey)

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app-bg px-[18px] py-[22px] md:px-10 md:py-7">
      {/* Fixed/floating, not in normal flow - on mobile they sit over the top card rather than
          pushing it down, and free up that vertical space for the cards (no-scroll budget). */}
      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />

      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row md:items-center md:justify-center md:gap-10">
        <div
          ref={referenceSlotRef}
          className="flex min-h-0 w-full flex-1 flex-col md:w-[300px] md:flex-none"
        >
          <PersonCard
            key={reference.id}
            name={reference.name}
            value={reference.value}
            valueKind={config.valueKind}
            subtitle={t(config.hasLabelKey)}
            thumbnailUrl={thumbnailUrl(reference.id)}
          />
        </div>

        <div className="relative flex min-h-0 w-full flex-1 flex-col md:w-[300px] md:flex-none">
          {revealResult?.nextRound && (
            <div className="absolute inset-0 z-0">
              <CandidateCard
                key={revealResult.nextRound.candidate_id}
                name={revealResult.nextRound.candidate_name}
                thumbnailUrl={thumbnailUrl(revealResult.nextRound.candidate_id)}
                phase="guessing"
                value={null}
                valueKind={config.valueKind}
                subtitle={t(config.questionKey, { name: revealResult.nextRound.candidate_name })}
                primaryGuess={config.primaryGuess}
                primaryLabel={primaryLabel}
                secondaryLabel={secondaryLabel}
                correct={null}
                onGuess={() => {}}
              />
            </div>
          )}
          <div
            ref={slidingCardRef}
            className="relative z-10 flex h-full min-h-0 flex-col md:h-auto"
            style={{
              transform: sliding
                ? `translate(${slideOffset.x}px, ${slideOffset.y}px)`
                : "translate(0px, 0px)",
              transition: transitionEnabled
                ? `transform ${SLIDE_TRANSITION_MS}ms ease-out`
                : "none",
            }}
            onTransitionEnd={handleSlideEnd}
          >
            <CandidateCard
              key={candidate.id}
              name={candidate.name}
              thumbnailUrl={thumbnailUrl(candidate.id)}
              phase={candidatePhase}
              value={revealedValue}
              valueKind={config.valueKind}
              subtitle={t(config.questionKey, { name: candidate.name })}
              primaryGuess={config.primaryGuess}
              primaryLabel={primaryLabel}
              secondaryLabel={secondaryLabel}
              correct={revealResult?.correct ?? null}
              onGuess={handleGuess}
              onCountDone={handleCountDone}
              pendingGuess={pendingGuess}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
