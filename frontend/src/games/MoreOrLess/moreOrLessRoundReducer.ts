import type { MoreOrLessGuess, MoreOrLessRoundOut } from "../../api/types/moreOrLess"
import type { CandidatePhase } from "./CandidateCard"

type PersonRef = { id: string; name: string }

// One round of MoreOrLess on screen: the reference card, the candidate being guessed, and the
// guess -> count-up/reveal -> slide-to-next-round sequence. These change together (a resolved
// guess sets the result and the revealed value at once; the slide's end promotes the candidate to
// reference and resets everything else), so they move as one reducer.
export interface MoreOrLessRoundState {
  reference: (PersonRef & { value: number | string }) | null
  candidate: (PersonRef & { roundId: string }) | null
  candidatePhase: CandidatePhase
  // valueKind "count": the revealed number, animated in by CountUpValueBadge.
  countTarget: number | null
  // valueKind "date": the revealed date - never animated, just shown once revealed.
  revealValue: string | null
  revealResult: { correct: boolean | null; nextRound: MoreOrLessRoundOut | null } | null
  // The guess whose request is in flight, for the buttons' own loading state (see CandidateCard).
  pendingGuess: MoreOrLessGuess | null
  sliding: boolean
  // Off for the one frame after a slide, so the cards snap back into place instead of animating
  // back from their slid position.
  transitionEnabled: boolean
  slideOffset: { x: number; y: number }
}

export type MoreOrLessRoundAction =
  | {
      type: "roundApplied"
      reference: MoreOrLessRoundState["reference"]
      candidate: MoreOrLessRoundState["candidate"]
    }
  // `counting`: valueKind "count" shows its "counting" phase right away; "date" stays "guessing"
  // through the request and jumps straight to "revealed".
  | { type: "guessSubmitted"; guess: MoreOrLessGuess; counting: boolean }
  | {
      type: "guessResolved"
      correct: boolean | null
      nextRound: MoreOrLessRoundOut | null
      value: { kind: "count"; value: number } | { kind: "date"; value: string }
    }
  | { type: "guessSettled" }
  | { type: "countDone" }
  // `offset` null: the sliding card couldn't be measured - slide with the last known offset.
  | { type: "slideStarted"; offset: { x: number; y: number } | null }
  | { type: "slideFinished" }
  | { type: "transitionReenabled" }

export const INITIAL_MORE_OR_LESS_ROUND: MoreOrLessRoundState = {
  reference: null,
  candidate: null,
  candidatePhase: "guessing",
  countTarget: null,
  revealValue: null,
  revealResult: null,
  pendingGuess: null,
  sliding: false,
  transitionEnabled: true,
  slideOffset: { x: 0, y: 0 },
}

export function moreOrLessRoundReducer(
  state: MoreOrLessRoundState,
  action: MoreOrLessRoundAction,
): MoreOrLessRoundState {
  switch (action.type) {
    case "roundApplied":
      return {
        ...state,
        reference: action.reference,
        candidate: action.candidate,
        candidatePhase: "guessing",
        countTarget: null,
        revealValue: null,
        revealResult: null,
        sliding: false,
      }
    case "guessSubmitted":
      return {
        ...state,
        pendingGuess: action.guess,
        candidatePhase: action.counting ? "counting" : state.candidatePhase,
      }
    case "guessResolved":
      return {
        ...state,
        revealResult: { correct: action.correct, nextRound: action.nextRound },
        ...(action.value.kind === "count"
          ? { countTarget: action.value.value }
          : { revealValue: action.value.value, candidatePhase: "revealed" as const }),
      }
    case "guessSettled":
      return { ...state, pendingGuess: null }
    case "countDone":
      return state.candidatePhase === "counting" ? { ...state, candidatePhase: "revealed" } : state
    case "slideStarted":
      return { ...state, sliding: true, slideOffset: action.offset ?? state.slideOffset }
    case "slideFinished": {
      // Idempotent: once it has run, revealResult is null and every later call is a no-op - which
      // is what lets transitionend and the fallback timer both finish the slide.
      const finalValue = state.countTarget ?? state.revealValue
      const nextRound = state.revealResult?.nextRound
      if (!nextRound || finalValue === null || !state.candidate) return state
      return {
        ...state,
        transitionEnabled: false,
        sliding: false,
        reference: { id: state.candidate.id, name: state.candidate.name, value: finalValue },
        candidate: {
          id: nextRound.candidate_id,
          name: nextRound.candidate_name,
          roundId: nextRound.id,
        },
        candidatePhase: "guessing",
        countTarget: null,
        revealValue: null,
        revealResult: null,
      }
    }
    case "transitionReenabled":
      return { ...state, transitionEnabled: true }
  }
}
