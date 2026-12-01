import type { RefObject } from "react"
import { useCallback, useEffect, useReducer, useRef } from "react"

// Per-attempt budget for a photo to either paint or fail. A retry re-requests the same URL, so the
// browser serves whatever it already holds (its own HTTP cache, or the service worker's Cache
// Storage) and resolves instantly - only the first attempt pays for the network. See
// useImageLoad's docstring for why retrying is what actually fixes this. It's a budget for the
// whole download, not just for the server to start answering (an <img> exposes no "first byte"
// event), so it's sized for a ~1440px preview on a slow-but-working connection rather than for a
// fast one: cutting off a download that's still progressing restarts it from zero, and on that
// same connection the restart never finishes either. A request that gets *no* answer at all is
// already cut off sooner by the service worker (src/sw.ts).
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

// Warms the browser's (and the service worker's) cache for a photo the player hasn't navigated to
// yet, so the <img> that later shows it resolves instantly. A plain Image rather than a fetch():
// nothing here needs the bytes in JS, and holding them as a blob would just keep a third copy of
// every prefetched photo in memory for the rest of the session.
export function prefetchImage(url: string): void {
  const img = new Image()
  img.decoding = "async"
  img.src = url
}

export type ImageLoadStatus = "loading" | "loaded" | "failed"

export interface ImageLoadState {
  status: ImageLoadStatus
  // How many attempts have been spent, 0-based - the retry budget, capped by MAX_IMAGE_ATTEMPTS.
  attempt: number
  // Bumped on every fresh start (automatic retry or manual). Drives the <img>'s `key`, which is
  // what actually forces a new element; kept separate from `attempt` so that a manual retry, which
  // resets the budget to 0, still produces a key nobody has seen before.
  generation: number
  // An attempt failed and the next one is waiting out its backoff (retryDelayMs) - the failed
  // element stays mounted until then, and no per-attempt timer runs.
  retryScheduled: boolean
}

export type ImageLoadAction =
  // A manual retry: start over with a full budget, on a brand-new element.
  | { type: "reset" }
  // The photo itself changed: start over with a full budget, but leave `generation` alone - the
  // new src already changes imgKey, so bumping it too would mount a second element (and start a
  // second download) for the same new photo.
  | { type: "srcChanged" }
  | { type: "loaded" }
  // The <img> fired onError, or this attempt ran out of time. Both mean "this element is not going
  // to paint", and both spend one attempt from the same budget.
  | { type: "attemptFailed" }
  // The backoff after a failed attempt is over: mount a new element.
  | { type: "retryNow" }

export const initialImageLoadState: ImageLoadState = {
  status: "loading",
  attempt: 0,
  generation: 0,
  retryScheduled: false,
}

// Kept pure and outside the hook so the transitions are testable without a DOM - the DOM-dependent
// half (is this image already decoded? has this attempt run out of time?) lives in useImageLoad and
// only ever *dispatches* into this.
export function imageLoadReducer(state: ImageLoadState, action: ImageLoadAction): ImageLoadState {
  switch (action.type) {
    case "reset":
      // Idempotent on a state that's already a fresh first attempt - there's nothing to retry yet,
      // and bumping `generation` would remount the very element whose request just started.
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
      // Already resolved one way or the other - a late timeout firing after the photo painted must
      // not knock it back off screen. Same for a second report (onError plus a timeout) of the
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

export interface ImageLoad {
  status: ImageLoadStatus
  imgRef: RefObject<HTMLImageElement | null>
  // Must be passed to the <img> as `key={imgKey}` - see the docstring below.
  imgKey: string
  onLoad: () => void
  onError: () => void
  retry: () => void
}

function isPainted(img: HTMLImageElement | null): boolean {
  // `complete` alone isn't enough: a *failed* image is complete too, and reports naturalWidth 0.
  return !!img && img.complete && img.naturalWidth > 0
}

// Load/error/retry state for a single <img>, with the one guarantee the raw element can't give:
// it always resolves. A photo either paints, recovers on a retry, or ends up `failed` with
// something the player can act on - it can never sit on a spinner forever.
//
// Two independent failure modes make that necessary, and both were observed on this app's own
// fullscreen photos:
//
//   - The response never reaches the element. A stalled connection fires neither `load` nor
//     `error`, and with a service worker in front (src/sw.ts) the element is waiting on
//     respondWith() rather than on a socket, so it loses even the browser's own network timeout.
//     `imgKey` is the answer: changing an <img>'s key mounts a fresh element, which is the only
//     thing that makes the browser deliver the resource again - reassigning `src` to the value it
//     already has does nothing at all. The retried URL is deliberately identical, with no
//     cache-busting, because the copy the browser or the service worker already holds is exactly
//     what makes a retry instant.
//   - The `load` event is missed. React attaches onLoad during commit and this hook's own reset
//     runs in a passive effect after it, so a photo already in cache can fire `load` in between and
//     the state meaning "painted" is lost while the pixels sit right there. `isPainted` covers that
//     with no network at all, and is checked *before* every retry - so the common recovery costs
//     one DOM read rather than a request.
export function useImageLoad(src: string): ImageLoad {
  const [state, dispatch] = useReducer(imageLoadReducer, initialImageLoadState)
  const imgRef = useRef<HTMLImageElement>(null)

  // A new photo starts over - but only after checking whether the element we were handed is
  // already showing it. Blindly resetting to "loading" here would strand an
  // already-decoded cached photo behind a permanent spinner: it never fires another load event.
  useEffect(() => {
    dispatch(isPainted(imgRef.current) ? { type: "loaded" } : { type: "srcChanged" })
  }, [src])

  // One timer per attempt - `generation` is a dependency so every retry gets its own fresh budget,
  // and `status` so a resolved photo stops arming timers. While a retry is scheduled, the timer
  // armed instead is the backoff, and the photo gets one last isPainted check before it ends -
  // a late `load` can still land on the element that "failed".
  useEffect(() => {
    if (state.status !== "loading") return
    if (state.retryScheduled) {
      const timer = setTimeout(() => {
        dispatch(isPainted(imgRef.current) ? { type: "loaded" } : { type: "retryNow" })
      }, retryDelayMs(state.attempt))
      return () => clearTimeout(timer)
    }
    const timer = setTimeout(() => {
      dispatch(isPainted(imgRef.current) ? { type: "loaded" } : { type: "attemptFailed" })
    }, IMAGE_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [src, state.generation, state.status, state.retryScheduled, state.attempt])

  const onLoad = useCallback(() => dispatch({ type: "loaded" }), [])
  const onError = useCallback(() => dispatch({ type: "attemptFailed" }), [])
  const retry = useCallback(() => dispatch({ type: "reset" }), [])

  return {
    status: state.status,
    imgRef,
    imgKey: `${src}#${state.generation}`,
    onLoad,
    onError,
    retry,
  }
}
