import { useEffect, useEffectEvent, useState } from "react"

import { EntityCell } from "./EntityCell"
import {
  CLUE_CELL_WRAPPER_CLASS,
  FADE_IN_ANIMATION_STYLE,
  PERSON_COL,
  ROW_ENTER_MS,
  ROW_GROW_ANIMATION_STYLE,
  ROW_MIN_H_CLASS,
} from "./guessTableColumns"
import type { GuessTableSpec } from "./guessTableSpecs"

// Timing budget for the guess-reveal sequence - fixed after eyeballing it on screen, not derived
// from anything. Both modes have 6 tiles, so one row takes roughly
// ROW_ENTER_MS + 6 * REVEAL_STEP_MS + HOLD_MS ≈ 2.5s, in line with the other games' own
// REVEAL_HOLD_MS (2400ms Geo/Date, 2800ms WTP).
const REVEAL_STEP_MS = 260
const HOLD_MS = 500

type RowPhase = "entering" | "revealing" | "done"

interface AnimatedGuessRowProps<TRound, TTarget> {
  spec: GuessTableSpec<TRound, TTarget>
  round: TRound
  // Fired exactly once, when the whole sequence (grow-in + all clues revealed + hold) finishes.
  // ImmichdleGame.tsx uses this to clear `animatingRoundId` and, if this was the game's last guess,
  // advance to the finished screen.
  onDone: () => void
}

// The currently-entering row of GuessTable's live-play table - pushes the table down as it grows
// to its natural height (a CSS grid-rows animation, not a measured pixel push - see index.css),
// then reveals its clue tiles left-to-right one at a time. Only ever rendered during live play, so
// there's no target/actions-column handling here.
export function AnimatedGuessRow<TRound, TTarget>({
  spec,
  round,
  onDone,
}: AnimatedGuessRowProps<TRound, TTarget>) {
  const [phase, setPhase] = useState<RowPhase>("entering")
  const [revealCount, setRevealCount] = useState(0)
  const totalSteps = spec.columns.length
  // An effect event, not a dependency - onDone is a fresh closure every parent render, and listing
  // it would restart this row's own timers whenever the parent re-renders for an unrelated reason.
  const finish = useEffectEvent(() => onDone())

  useEffect(() => {
    const timer = setTimeout(() => setPhase("revealing"), ROW_ENTER_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (phase !== "revealing") return
    if (revealCount >= totalSteps) {
      const timer = setTimeout(() => {
        setPhase("done")
        finish()
      }, HOLD_MS)
      return () => clearTimeout(timer)
    }
    const timer = setTimeout(() => setRevealCount((n) => n + 1), REVEAL_STEP_MS)
    return () => clearTimeout(timer)
  }, [phase, revealCount, totalSteps])

  const guess = spec.guessEntity(round)

  return (
    <div className="grid" style={{ ...ROW_GROW_ANIMATION_STYLE, gridTemplateRows: "1fr" }}>
      <div className="min-h-0 overflow-hidden">
        <div className={`flex border-t border-line first:border-t-0 ${ROW_MIN_H_CLASS}`}>
          <div className={PERSON_COL}>
            {/* h-full so EntityCell's own h-full (which centers its content vertically) has an
                actual height to resolve against - otherwise the cell collapses to the top of the
                row instead of centering. */}
            <div className="h-full" style={FADE_IN_ANIMATION_STYLE}>
              <EntityCell src={spec.thumbnailUrl(guess.id)} name={guess.name} />
            </div>
          </div>
          {spec.columns.map((column, index) => (
            <div key={column.key} className={CLUE_CELL_WRAPPER_CLASS}>
              {column.animatedCell(round, index < revealCount)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
