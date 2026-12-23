import type { ReactNode } from "react"
import { useEffect, useEffectEvent, useRef } from "react"
import { useTranslation } from "react-i18next"

import type { TimelineCardSize, TimelineCardVariant } from "./TimelineCard"
import { TimelineCard } from "./TimelineCard"
import { prefersReducedMotion } from "../../motion"

// The strip is a plain scrollable list, NOT a proportional timeline ruler: fixed card width and
// fixed gap between every pair of cards, no matter how far
// apart their real dates are. Nothing here reuses Guessr/TimelineRuler.tsx or any of its
// scale/zoom math.
const TRACK_GAP_CLASS = "gap-2.5 md:gap-3.5"
// Every gap's height matches the track's own card size (TimelineCard.tsx's SIZE_CLASS) so the row
// stays visually aligned.
const GAP_HEIGHT_CLASS: Record<"sm" | "md", string> = {
  sm: "h-40 md:h-44",
  md: "h-64 md:h-72",
}
// Full width: every gap is the same size regardless of position - the two extremes included - so
// no slot is an easier or harder tap target than another, and deliberately generous (well past the
// ~44px minimum touch target) since this is the primary way to place a guess in live play.
const GAP_FULL_WIDTH_CLASS: Record<"sm" | "md", string> = {
  sm: "w-14 md:w-16",
  md: "w-16 md:w-20",
}
// "Ver rondas" only - a gap with no marker in it (hideNeutralGaps) has nothing to show, so it
// shrinks to a thin breathing gap between its two neighboring cards instead of reserving a full
// tap-target's worth of empty space (only the live-play "every slot is a real tap target" gap needs
// GAP_FULL_WIDTH_CLASS's generous width).
const GAP_NEUTRAL_WIDTH_CLASS = "w-2 md:w-3"
const GAP_MARKER_CLASS = "h-9 w-9 rounded-xl md:h-10 md:w-10"

export interface TrackCard {
  // An asset or, when it has a name, a person.
  id: string
  name: string | null
  date: string | null
  variant?: TimelineCardVariant
  // false while this card's slot is reserved for layout/measurement but not yet meant to be seen -
  // the fly-in animation target in TimelineGame.tsx renders it invisible for one frame so its final
  // position can be measured before the floating "big card" animates toward it.
  visible?: boolean
  // "Ver rondas" only - forwarded straight to TimelineCard's own badge/actions props.
  badge?: string
  actions?: ReactNode
}

export type TrackSlotKind = "gap" | "card"

interface TimelineTrackProps {
  cards: TrackCard[]
  selectedSlot: number | null
  onSelectSlot: (slot: number) => void
  selectable: boolean
  // Extra highlighted gap with no card in it - the real insertion point on a missed guess.
  markerSlot?: number | null
  // "Ver rondas" only - every other (non-marker, non-selected) gap renders as empty space instead
  // of its neutral bordered square, since there's nothing to pick in a read-only board.
  hideNeutralGaps?: boolean
  // Live play uses "sm" (compact, alongside the big card); "Ver rondas" uses "md" (the whole
  // viewport is the board, so cards can afford to be bigger).
  cardSize?: "sm" | "md"
  registerSlotRef?: (kind: TrackSlotKind, index: number, el: HTMLDivElement | null) => void
  // Bumped by the caller whenever focusTarget should be scrolled into view again, even if the
  // target itself didn't change (e.g. re-focusing the same slot after a resize).
  focusToken?: number
  focusTarget?: { kind: TrackSlotKind; index: number } | null
  // Live play only (TimelineGame.tsx) - opens a full-size modal for an already-placed card.
  // Undefined in "Ver rondas" (TimelineRounds.tsx already has its own per-card actions menu).
  onCardClick?: (card: TrackCard) => void
}

export function TimelineTrack({
  cards,
  selectedSlot,
  onSelectSlot,
  selectable,
  markerSlot = null,
  hideNeutralGaps = false,
  cardSize = "sm",
  registerSlotRef,
  focusToken,
  focusTarget,
  onCardClick,
}: TimelineTrackProps) {
  const { t } = useTranslation()
  const elementsRef = useRef<Map<string, HTMLDivElement>>(new Map())

  const scrollToFocus = useEffectEvent(() => {
    if (!focusTarget) return
    const el = elementsRef.current.get(`${focusTarget.kind}-${focusTarget.index}`)
    el?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      inline: "center",
      block: "nearest",
    })
  })
  // focusToken is the re-run trigger: the same target can be focused twice in a row.
  useEffect(() => {
    scrollToFocus()
  }, [focusToken])

  function setRef(kind: TrackSlotKind, index: number, el: HTMLDivElement | null) {
    const key = `${kind}-${index}`
    if (el) elementsRef.current.set(key, el)
    else elementsRef.current.delete(key)
    registerSlotRef?.(kind, index, el)
  }

  return (
    <div
      className={`flex w-full items-center overflow-x-auto px-4 py-3 [scrollbar-width:thin] md:px-8 ${TRACK_GAP_CLASS}`}
    >
      {Array.from({ length: cards.length + 1 }, (_, gapIndex) => gapIndex).map((gapIndex) => {
        const card = cards[gapIndex]
        const highlighted = selectedSlot === gapIndex || markerSlot === gapIndex
        const gapWidthClass =
          hideNeutralGaps && !highlighted ? GAP_NEUTRAL_WIDTH_CLASS : GAP_FULL_WIDTH_CLASS[cardSize]
        return (
          // Keyed by the card the slot carries, not by its index: inserting a card shifts every
          // later index by one, and an index key would hand each of those slots a different card,
          // remounting all of them. The last slot (a gap with no card after it) is the only one
          // without a card.
          <div key={card?.id ?? "slot-end"} className="flex flex-none items-center">
            <div
              ref={(el) => setRef("gap", gapIndex, el)}
              className={`flex flex-none items-center justify-center ${GAP_HEIGHT_CLASS[cardSize]} ${gapWidthClass}`}
            >
              <button
                type="button"
                aria-label={t("timeline.selectSlotAria", {
                  position: gapIndex + 1,
                  total: cards.length + 1,
                })}
                aria-pressed={selectable ? selectedSlot === gapIndex : undefined}
                disabled={!selectable}
                onClick={() => onSelectSlot(gapIndex)}
                className="flex h-full w-full items-center justify-center disabled:cursor-default"
              >
                {(highlighted || !hideNeutralGaps) && (
                  <span
                    className={`${GAP_MARKER_CLASS} border-2 transition-colors ${
                      selectedSlot === gapIndex
                        ? "border-primary bg-primary/20"
                        : markerSlot === gapIndex
                          ? "border-emerald-500 bg-emerald-500/20"
                          : "border-line-strong bg-transparent"
                    }`}
                  />
                )}
              </button>
            </div>
            {card && (
              <div
                ref={(el) => setRef("card", gapIndex, el)}
                className={card.visible === false ? "opacity-0" : ""}
              >
                <TimelineCard
                  key={card.id}
                  id={card.id}
                  name={card.name}
                  date={card.date}
                  size={cardSize as TimelineCardSize}
                  variant={card.variant ?? "default"}
                  badge={card.badge}
                  actions={card.actions}
                  onClick={onCardClick ? () => onCardClick(card) : undefined}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
