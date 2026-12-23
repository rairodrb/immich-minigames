import type { RefObject } from "react"
import { useEffect, useRef } from "react"

import { IMAGE_TIMEOUT_MS, useRetryBudget } from "./retryBudget"
import type { RetryStatus } from "./retryBudget"

// Warms the browser's (and the service worker's) cache for a photo the player hasn't navigated to
// yet, so the <img> that later shows it resolves instantly. A plain Image rather than a fetch():
// nothing here needs the bytes in JS, and holding them as a blob would just keep a third copy of
// every prefetched photo in memory for the rest of the session.
export function prefetchImage(url: string): void {
  const img = new Image()
  img.decoding = "async"
  img.src = url
}

// Prefetches a round that isn't on screen yet: its first photo alone, and the rest only once that
// one settles - on a slow connection they'd otherwise share the bandwidth of the only photo the
// round needs to start. Returns a function that calls off whatever hasn't been requested yet; a
// request already under way is left to finish, since the <img> about to show it picks it up.
export function prefetchInOrder(urls: string[]): () => void {
  const [first, ...rest] = urls
  if (first === undefined) return () => {}
  let cancelled = false
  const prefetchRest = () => {
    if (!cancelled) rest.forEach(prefetchImage)
  }
  const img = new Image()
  img.decoding = "async"
  img.onload = prefetchRest
  img.onerror = prefetchRest
  img.src = first
  return () => {
    cancelled = true
  }
}

export type ImageLoadStatus = RetryStatus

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
  const imgRef = useRef<HTMLImageElement>(null)
  // A new photo starts over - but only after checking whether the element we were handed is
  // already showing it. Blindly resetting to "loading" would strand an already-decoded cached
  // photo behind a permanent spinner: it never fires another load event. The same check runs
  // before every retry - a late `load` can still land on the element that "failed".
  const { state, loaded, attemptFailed, retry } = useRetryBudget(src, () =>
    isPainted(imgRef.current),
  )

  // One timer per attempt - `generation` is a dependency so every retry gets its own fresh budget,
  // and `status` so a resolved photo stops arming timers. While a retry is scheduled the budget's
  // own backoff runs instead.
  useEffect(() => {
    if (state.status !== "loading" || state.retryScheduled) return
    const timer = setTimeout(() => {
      if (isPainted(imgRef.current)) loaded()
      else attemptFailed()
    }, IMAGE_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [src, state.generation, state.status, state.retryScheduled, loaded, attemptFailed])

  return {
    status: state.status,
    imgRef,
    // Changing the key is what mounts a fresh element - see the docstring above.
    imgKey: `${src}#${state.generation}`,
    onLoad: loaded,
    onError: attemptFailed,
    retry,
  }
}
