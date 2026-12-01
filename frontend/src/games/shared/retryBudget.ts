import { useCallback, useEffect, useEffectEvent, useReducer } from "react"

// The one retry policy every image in the app follows, whichever way it is loaded: a photo the
// <img> fetches itself (imageLoading.ts) or a thumbnail fetched through the queue
// (thumbnailQueue.ts). Both spend the same budget, wait out the same backoff, and give up the same
// way - only *how* an attempt is made and noticed to have failed differs between them.

// Per-attempt budget for an image to either arrive or fail. It's a budget for the whole download,
// not just for the server to start answering (an <img> exposes no "first byte" event), so it's
// sized for a ~1440px preview on a slow-but-working connection rather than for a fast one: cutting
// off a download that's still progressing restarts it from zero, and on that same connection the
// restart never finishes either. A request that gets *no* answer at all is already cut off sooner
// by the service worker (src/sw.ts).
export const IMAGE_TIMEOUT_MS = 15_000

// One initial load plus two automatic retries. Past that the player gets a visible error with a
// button instead of a fourth silent attempt.
export const MAX_IMAGE_ATTEMPTS = 3

// Wait before each automatic retry, indexed by how many attempts have already failed (minus one).
// Never immediate: the failure that matters most here is the backend's thumbnail rate limit (a
// 429), and retrying the same URL on the spot just spends the rest of the budget - and more of
// the limit - within milliseconds.
const RETRY_DELAYS_MS = [1_000, 3_000]

export function retryDelayMs(failedAttempts: number): number {
  const slot = Math.min(Math.max(failedAttempts, 1), RETRY_DELAYS_MS.length) - 1
  return RETRY_DELAYS_MS[slot] ?? 0
}

export type RetryStatus = "loading" | "loaded" | "failed"

export interface RetryState {
  status: RetryStatus
  // How many attempts have been spent, 0-based - the retry budget, capped by MAX_IMAGE_ATTEMPTS.
  attempt: number
  // Bumped on every fresh start (automatic retry or manual): the signal to make a new attempt.
  // Kept separate from `attempt` so that a manual retry, which resets the budget to 0, still
  // produces a value nobody has seen before.
  generation: number
  // An attempt failed and the next one is waiting out its backoff (retryDelayMs) - no attempt is
  // made, and no per-attempt timer runs, until it's over.
  retryScheduled: boolean
}

export type RetryAction =
  // A manual retry: start over with a full budget, with a new generation.
  | { type: "reset" }
  // The image itself changed: start over with a full budget, but leave `generation` alone - the
  // new key already starts a new attempt, so bumping it too would start a second one for the same
  // image.
  | { type: "srcChanged" }
  | { type: "loaded" }
  // The attempt failed or ran out of time. Both mean "this attempt is not going to deliver", and
  // both spend one attempt from the same budget.
  | { type: "attemptFailed" }
  // The backoff after a failed attempt is over: make the next one.
  | { type: "retryNow" }

export const initialRetryState: RetryState = {
  status: "loading",
  attempt: 0,
  generation: 0,
  retryScheduled: false,
}

// Kept pure so the transitions are testable without a DOM or a network.
export function retryReducer(state: RetryState, action: RetryAction): RetryState {
  switch (action.type) {
    case "reset":
      // Idempotent on a state that's already a fresh first attempt - there's nothing to retry yet,
      // and bumping `generation` would restart the very attempt that just started.
      if (state.status === "loading" && state.attempt === 0) return state
      return {
        status: "loading",
        attempt: 0,
        generation: state.generation + 1,
        retryScheduled: false,
      }
    case "srcChanged":
      // Fires on mount too, where the state is already a fresh first attempt.
      if (state.status === "loading" && state.attempt === 0 && !state.retryScheduled) return state
      return { ...state, status: "loading", attempt: 0, retryScheduled: false }
    case "loaded":
      return { ...state, status: "loaded", retryScheduled: false }
    case "attemptFailed": {
      // Already resolved one way or the other - a late timeout firing after the image arrived must
      // not knock it back off screen. Same for a second report (an error plus a timeout) of the
      // attempt that already failed and is waiting out its backoff: it was counted once.
      if (state.status !== "loading" || state.retryScheduled) return state
      const attempt = state.attempt + 1
      if (attempt >= MAX_IMAGE_ATTEMPTS) return { ...state, status: "failed" }
      return { ...state, attempt, retryScheduled: true }
    }
    case "retryNow":
      if (!state.retryScheduled) return state
      return { ...state, generation: state.generation + 1, retryScheduled: false }
  }
}

export interface RetryBudget {
  state: RetryState
  loaded: () => void
  attemptFailed: () => void
  retry: () => void
}

const neverLoaded = () => false

// The budget for one image, identified by `key`: a new key starts over. The caller makes an attempt
// whenever `state.generation` changes while `state.status` is "loading" and no retry is scheduled,
// and reports back with `loaded`/`attemptFailed`; this owns the counting and the backoff between
// attempts.
//
// `isAlreadyLoaded` is asked before starting over for a new key and before every retry - an image
// that turns out to be on screen already is marked loaded instead of being requested again.
export function useRetryBudget(
  key: string | null,
  isAlreadyLoaded: () => boolean = neverLoaded,
): RetryBudget {
  const [state, dispatch] = useReducer(retryReducer, initialRetryState)
  const checkLoaded = useEffectEvent(isAlreadyLoaded)

  useEffect(() => {
    dispatch(checkLoaded() ? { type: "loaded" } : { type: "srcChanged" })
  }, [key])

  useEffect(() => {
    if (state.status !== "loading" || !state.retryScheduled) return
    const timer = setTimeout(() => {
      dispatch(checkLoaded() ? { type: "loaded" } : { type: "retryNow" })
    }, retryDelayMs(state.attempt))
    return () => clearTimeout(timer)
  }, [key, state.status, state.retryScheduled, state.attempt])

  const loaded = useCallback(() => dispatch({ type: "loaded" }), [])
  const attemptFailed = useCallback(() => dispatch({ type: "attemptFailed" }), [])
  const retry = useCallback(() => dispatch({ type: "reset" }), [])

  return { state, loaded, attemptFailed, retry }
}
