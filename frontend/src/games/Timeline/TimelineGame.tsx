import type { TransitionEvent } from "react"
import { useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { assetThumbnailUrl, playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { TimelineRoundOut } from "../../api/types/timeline"
import type { GameComponentProps } from "../catalog"
import { AssetPhoto } from "../shared/AssetPhoto"
import { Button } from "../shared/Button"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { RevealResultCard } from "../shared/RevealResultCard"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useRoundGame } from "../shared/useRoundGame"
import { PersonFace } from "./PersonFace"
import { PlacedCardModal } from "./PlacedCardModal"
import { INITIAL_TIMELINE_FLY, timelineFlyReducer } from "./timelineFlyReducer"
import type { TrackCard, TrackSlotKind } from "./TimelineTrack"
import { TimelineTrack } from "./TimelineTrack"
import { adjustedMarkerSlot, isTimelineRound, toTrackCard } from "./timelineBoard"

const GAME_TYPE = GameType.Timeline
const DESCRIPTION_KEYS: Record<string, string> = {
  [Mode.Pictures]: "timeline.start.pictures",
  [Mode.Persons]: "timeline.start.persons",
}
const REVEAL_HOLD_MS = 2200
const FLY_TRANSITION_MS = 500
// How long past the fly-in's own duration to wait for transitionend before finishing it anyway - it
// never fires when the transition doesn't actually run (zero offset, transitions disabled), which
// would leave the flying card covering the track and the result never focused.
const TRANSITION_END_FALLBACK_MARGIN_MS = 150

// The strip pinned to the bottom of the screen (TimelineTrack.tsx) and the amount of space
// reserved above it for the big card - one h-*/bottom-* pair per breakpoint, kept next to each
// other so a height change is a single edit (same "pixel coupling" convention as Dateguessr/
// TimelineRuler.tsx's RULER_HEIGHT_CLASS/RULER_BOTTOM_CLASS, though nothing here reuses that file).
// Sized to TimelineCard.tsx's "sm" card height (SIZE_CLASS.sm: h-40/md:h-44) plus
// TimelineTrack.tsx's own py-3 (12px top+bottom) and a couple px of rounding safety - not a
// round Tailwind step, to avoid leaving visible empty space below the cards. Resize together when
// the card size changes.
// Each also adds the device's bottom safe area (the iPhone home indicator; 0 elsewhere), taken up
// by the track's own bottom padding so the cards stay above it.
const TRACK_HEIGHT_CLASS =
  "h-[calc(186px_+_env(safe-area-inset-bottom))] md:h-[calc(202px_+_env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)]"
const TRACK_BOTTOM_CLASS =
  "bottom-[calc(186px_+_env(safe-area-inset-bottom))] md:bottom-[calc(202px_+_env(safe-area-inset-bottom))]"
// Track height + a breathing gap - for the confirm button / reveal card floating just above it.
const ABOVE_TRACK_BOTTOM_CLASS =
  "bottom-[calc(198px_+_env(safe-area-inset-bottom))] md:bottom-[calc(218px_+_env(safe-area-inset-bottom))]"

// Ring shown once the card has "become a card" (see its render site below) and the guess is
// known - no ring while it's still just a plain photo, and none while correct/wrong isn't known
// yet either.
const BIG_CARD_RING_CLASS: Record<"default" | "correct" | "wrong", string> = {
  default: "",
  correct: "ring-4 ring-emerald-500",
  wrong: "ring-4 ring-rose-500",
}

// Every mode plays the same - what changes is what the cards are, which each card tells by itself
// (see timelineBoard.ts's cardKind).
export function TimelineGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()
  const { mode = Mode.Pictures } = useParams<{ mode: string }>()

  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  // Full-size view for a tap on an already-placed track card (PlacedCardModal, rendered below).
  const [viewingCard, setViewingCard] = useState<TrackCard | null>(null)

  // Reveal fly-in animation (see timelineFlyReducer.ts): the big card's offset to the guessed slot
  // is measured for real via getBoundingClientRect (never a fixed pixel constant, which would only
  // hold at one screen size - same as MoreOrLess's slide). Its uniform scale lands the photo flush
  // with the target on its longer axis and slightly short on the other - fine, since the flying
  // box's opacity drops to 0 the instant it finishes, handing off to the real TimelineCard
  // underneath.
  const [fly, dispatchFly] = useReducer(timelineFlyReducer, INITIAL_TIMELINE_FLY)
  const { flyTransform, flyReady, transitionEnabled, revealDone, focusTarget, focusToken } = fly

  const bigCardRef = useRef<HTMLDivElement>(null)
  const cardSlotRefs = useRef<Map<number, HTMLDivElement>>(new Map())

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
  } = useRoundGame<TimelineRoundOut, number>({
    gameType: GAME_TYPE,
    mode,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound: isTimelineRound,
    playRound: (gameId, roundId, guess) => playRound(gameId, roundId, { slot: guess }),
    onNewRound: () => {
      setSelectedSlot(null)
      dispatchFly({ type: "newRound" })
    },
    // A person's face is a small thumbnail with its own loading queue - only photos are worth it.
    roundPhotoUrls: (next) => (next.card_name === null ? [assetThumbnailUrl(next.card_id)] : []),
    daily,
  })

  // Measures the fly-in target as soon as a guess is revealed - see the state comment above.
  // Re-runs only on the identity of the round being revealed, not its fields (re-measuring on every
  // field change of the same round would restart the animation) - hence an Effect Event.
  const measureFly = useEffectEvent((): number | null => {
    if (!round || round.guess_slot === null) return null
    const bigEl = bigCardRef.current
    const targetEl = cardSlotRefs.current.get(round.guess_slot)
    if (!bigEl || !targetEl) {
      dispatchFly({ type: "flySkipped" })
      return null
    }
    const fromRect = bigEl.getBoundingClientRect()
    const toRect = targetEl.getBoundingClientRect()
    dispatchFly({
      type: "flyMeasured",
      transform: {
        dx: toRect.left + toRect.width / 2 - (fromRect.left + fromRect.width / 2),
        dy: toRect.top + toRect.height / 2 - (fromRect.top + fromRect.height / 2),
        scale: Math.min(toRect.width / fromRect.width, toRect.height / fromRect.height),
      },
    })
    return requestAnimationFrame(() => dispatchFly({ type: "flyStarted" }))
  })
  const roundId = round?.id
  useLayoutEffect(() => {
    if (phase !== "revealed" || roundId === undefined) return
    const raf = measureFly()
    if (raf === null) return
    return () => cancelAnimationFrame(raf)
  }, [phase, roundId])

  // Re-enables the transition one frame after it was turned off for an instant reset (onNewRound) -
  // identical pattern to MoreOrLessGame.tsx's own transitionEnabled effect.
  useLayoutEffect(() => {
    if (transitionEnabled) return
    const raf = requestAnimationFrame(() => dispatchFly({ type: "transitionReenabled" }))
    return () => cancelAnimationFrame(raf)
  }, [transitionEnabled])

  // Shared by transitionend and the fallback timer below; the reducer makes whichever arrives
  // second a no-op. Focus lands on the placed card when right, on the correct gap when wrong.
  function finishFly() {
    let focus: { kind: TrackSlotKind; index: number } | null = null
    if (round && round.guess_slot !== null) {
      if (round.correct) focus = { kind: "card", index: round.guess_slot }
      else if (round.correct_slot !== null)
        focus = { kind: "gap", index: adjustedMarkerSlot(round.correct_slot, round.guess_slot) }
    }
    dispatchFly({ type: "flyFinished", focus })
  }

  function handleFlyTransitionEnd(e: TransitionEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || e.propertyName !== "transform" || !flyReady) return
    finishFly()
  }

  const onFlyFallback = useEffectEvent(() => finishFly())
  useEffect(() => {
    if (!flyReady) return
    const timer = setTimeout(
      () => onFlyFallback(),
      FLY_TRANSITION_MS + TRANSITION_END_FALLBACK_MARGIN_MS,
    )
    return () => clearTimeout(timer)
  }, [flyReady])

  function registerSlotRef(kind: TrackSlotKind, index: number, el: HTMLDivElement | null) {
    if (kind !== "card") return
    if (el) cardSlotRefs.current.set(index, el)
    else cardSlotRefs.current.delete(index)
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
        description={t(DESCRIPTION_KEYS[mode] ?? "timeline.start.pictures")}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !round) return null

  const displayCards: TrackCard[] =
    phase === "revealed" && round.guess_slot !== null && round.card_date !== null
      ? [
          ...round.board.slice(0, round.guess_slot).map(toTrackCard),
          {
            id: round.card_id,
            name: round.card_name,
            date: round.card_date,
            variant: round.correct ? "correct" : "wrong",
            visible: revealDone,
          },
          ...round.board.slice(round.guess_slot).map(toTrackCard),
        ]
      : round.board.map(toTrackCard)

  const markerSlot =
    phase === "revealed" &&
    round.correct === false &&
    round.correct_slot !== null &&
    round.guess_slot !== null
      ? adjustedMarkerSlot(round.correct_slot, round.guess_slot)
      : null

  const bigCardTransform =
    flyReady && flyTransform
      ? `translate(${flyTransform.dx}px, ${flyTransform.dy}px) scale(${flyTransform.scale})`
      : "translate(0px, 0px) scale(1)"

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-app-bg">
      {/* Fullscreen photo while guessing - same "fixed inset-0 down to the controls below it"
          sizing Geoguessr/Dateguessr use for their own AssetCarousel, not a small boxed-in card
          (it should look like a photo here, not a cropped card). Once
          submitted (phase leaves "guessing"), it "becomes a card" - rounded corners + a
          correct/wrong ring appear, and the same element scales/translates itself down into its
          track slot via bigCardTransform below - the DOM box itself never changes size, only its
          CSS transform, so the big-photo-to-small-card shrink is what the fly animation IS. */}
      <div
        ref={bigCardRef}
        className={`fixed inset-0 z-30 ${TRACK_BOTTOM_CLASS}`}
        style={{
          transform: bigCardTransform,
          transition: transitionEnabled ? `transform ${FLY_TRANSITION_MS}ms ease-out` : "none",
          opacity: revealDone ? 0 : 1,
        }}
        onTransitionEnd={handleFlyTransitionEnd}
      >
        {/* key forces a full remount per round so a previous round's zoom/pan doesn't carry over. */}
        <div
          key={round.card_id}
          className={`relative h-full w-full overflow-hidden bg-app-bg transition-[border-radius,box-shadow] ${
            phase === "guessing"
              ? ""
              : `rounded-2xl ${
                  BIG_CARD_RING_CLASS[
                    round.correct === true
                      ? "correct"
                      : round.correct === false
                        ? "wrong"
                        : "default"
                  ]
                }`
          }`}
        >
          {round.card_name === null ? (
            <AssetPhoto src={assetThumbnailUrl(round.card_id)} alt="" />
          ) : (
            <PersonFace id={round.card_id} name={round.card_name} />
          )}
        </div>
      </div>

      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />

      {/* Stays mounted while the guess is submitting, so its spinner shows; gone once revealed. */}
      {phase !== "revealed" && (
        <div className={`fixed ${ABOVE_TRACK_BOTTOM_CLASS} edge-left z-30`}>
          <Button
            variant="primary"
            className="px-6 py-3 shadow-card"
            onClick={() => selectedSlot !== null && submitGuess(selectedSlot)}
            disabled={selectedSlot === null || busy}
            loading={phase === "submitting"}
          >
            {t("timeline.confirmSlot")}
          </Button>
        </div>
      )}

      {revealed && round.score_delta !== null && (
        <RevealResultCard
          positionClassName={`${ABOVE_TRACK_BOTTOM_CLASS} edge-left`}
          scoreDelta={round.score_delta}
          level={round.correct ? "good" : "bad"}
          subtitle={t(round.correct ? "timeline.result.correct" : "timeline.result.wrong")}
        />
      )}

      <div
        className={`fixed inset-x-0 bottom-0 z-20 flex flex-col border-t border-line bg-surface shadow-card ${TRACK_HEIGHT_CLASS}`}
      >
        <TimelineTrack
          cards={displayCards}
          selectedSlot={selectedSlot}
          onSelectSlot={setSelectedSlot}
          selectable={phase === "guessing"}
          markerSlot={markerSlot}
          registerSlotRef={registerSlotRef}
          focusToken={focusToken}
          focusTarget={focusTarget}
          onCardClick={setViewingCard}
        />
      </div>

      {viewingCard && (
        <PlacedCardModal
          id={viewingCard.id}
          name={viewingCard.name}
          onClose={() => setViewingCard(null)}
        />
      )}
    </div>
  )
}
