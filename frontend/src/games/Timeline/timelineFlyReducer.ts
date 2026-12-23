import type { TrackSlotKind } from "./TimelineTrack"

type FocusTarget = { kind: TrackSlotKind; index: number }

// The reveal fly-in: the big card animates toward the track slot the player guessed, then hands off
// to the real TimelineCard underneath and moves keyboard focus to the result. A new round resets
// all of it at once; each step of the animation moves several fields together.
export interface TimelineFlyState {
  // A single uniform scale, not independent scaleX/scaleY - the "from" box (fullscreen) and the
  // "to" box (a small track card) don't share an aspect ratio, and a non-uniform CSS transform
  // scale stretches whatever's inside it.
  flyTransform: { dx: number; dy: number; scale: number } | null
  // Gates the transform: the first paint after measuring still shows the identity transform, then
  // a rAF flips this so the CSS transition actually animates to the target.
  flyReady: boolean
  // Off for the one frame after a new round, so the reset back to the identity transform doesn't
  // itself animate.
  transitionEnabled: boolean
  revealDone: boolean
  focusTarget: FocusTarget | null
  // Bumped every time focus should move, even to the same target twice in a row.
  focusToken: number
}

export type TimelineFlyAction =
  | { type: "newRound" }
  | { type: "flyMeasured"; transform: NonNullable<TimelineFlyState["flyTransform"]> }
  | { type: "flyStarted" }
  // Nothing to fly from or to (the card or its slot isn't rendered) - skip straight to the end.
  | { type: "flySkipped" }
  // `focus` null: nothing to move focus to.
  | { type: "flyFinished"; focus: FocusTarget | null }
  | { type: "transitionReenabled" }

export const INITIAL_TIMELINE_FLY: TimelineFlyState = {
  flyTransform: null,
  flyReady: false,
  transitionEnabled: true,
  revealDone: false,
  focusTarget: null,
  focusToken: 0,
}

export function timelineFlyReducer(
  state: TimelineFlyState,
  action: TimelineFlyAction,
): TimelineFlyState {
  switch (action.type) {
    case "newRound":
      return {
        ...state,
        flyTransform: null,
        flyReady: false,
        revealDone: false,
        focusTarget: null,
        transitionEnabled: false,
      }
    case "flyMeasured":
      return { ...state, flyTransform: action.transform }
    case "flyStarted":
      return { ...state, flyReady: true }
    case "flySkipped":
      return { ...state, revealDone: true }
    case "flyFinished":
      // transitionend and the fallback timer both finish it; whichever arrives second is a no-op.
      if (state.revealDone) return state
      return action.focus
        ? {
            ...state,
            revealDone: true,
            focusTarget: action.focus,
            focusToken: state.focusToken + 1,
          }
        : { ...state, revealDone: true }
    case "transitionReenabled":
      return { ...state, transitionEnabled: true }
  }
}
