import { useCallback, useEffect, useSyncExternalStore } from "react"

import { IMAGE_TIMEOUT_MS, useRetryBudget } from "./retryBudget"

// Matches the browser's own per-host HTTP/1.1 concurrency limit - generous for what Immich needs
// to serve, while still capping how many requests this app can pile onto the backend at once.
const MAX_CONCURRENT = 4

// Within this window, a resolved thumbnail is served straight from cache with no network activity
// at all. Past it, the stale copy is still shown immediately (never a loading state for something
// already seen this session) while a background refetch silently brings the cache up to date.
const FRESH_MS = 30 * 60 * 1000

// How many resolved thumbnails stay in memory as object URLs. Every one pins its blob until it's
// revoked, and a PWA tab can stay open for days - past this, the least recently used one that no
// mounted component is showing is evicted. Small avatars/cards, so this is a few MB at most.
const MAX_CACHED = 200

let active = 0
const waiting: Array<() => void> = []

function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++
    return Promise.resolve()
  }
  return new Promise((resolve) => waiting.push(resolve))
}

function release(): void {
  const next = waiting.shift()
  if (next) {
    next()
  } else {
    active--
  }
}

interface CacheEntry {
  objectUrl: string
  fetchedAt: number
}

// LRU by insertion order: a Map iterates oldest-first, and touch() moves a url to the end.
const cache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<CacheEntry>>()
const controllers = new Map<string, AbortController>()
// Components currently showing (or waiting on) each url - notified whenever its cached entry
// changes, and what keeps that entry safe from eviction.
const subscribers = new Map<string, Set<() => void>>()
// Bumped by clearThumbnailCache(): a fetch that was already past its abort point when the cache was
// cleared must not write the previous session's photo back into it.
let generation = 0

function touch(url: string, entry: CacheEntry): void {
  cache.delete(url)
  cache.set(url, entry)
}

// Revoking an object URL that an <img> already painted doesn't take the photo off screen, but a
// component still subscribed could re-render with it as `src` and get nothing - so entries in use
// are never evicted, even if that means going over MAX_CACHED for a while.
function evictOverflow(): void {
  for (const [url, entry] of cache) {
    if (cache.size <= MAX_CACHED) return
    if (subscribers.has(url)) continue
    cache.delete(url)
    URL.revokeObjectURL(entry.objectUrl)
  }
}

function store(url: string, entry: CacheEntry): void {
  const previous = cache.get(url)
  touch(url, entry)
  notify(url)
  // A revalidation replaced it: subscribers were just handed the new one above.
  if (previous && previous.objectUrl !== entry.objectUrl) {
    URL.revokeObjectURL(previous.objectUrl)
  }
  evictOverflow()
}

async function fetchQueued(url: string, controller: AbortController): Promise<CacheEntry> {
  await acquire()
  // Armed only once a slot is actually held, so the budget measures the network rather than the
  // wait behind other requests. Without it a connection that stalls instead of failing keeps its
  // slot forever, and since there are only MAX_CONCURRENT of them, four such requests strand every
  // thumbnail for the rest of the session on `{ url: null, failed: false }` - which the consumer
  // cannot tell apart from "still loading". The abort is what frees the slot, via the finally
  // below.
  const timer = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS)
  try {
    if (controller.signal.aborted) {
      throw new DOMException("aborted", "AbortError")
    }
    const response = await fetch(url, { credentials: "same-origin", signal: controller.signal })
    if (!response.ok) {
      throw new Error(`thumbnail fetch failed: ${response.status}`)
    }
    const blob = await response.blob()
    return { objectUrl: URL.createObjectURL(blob), fetchedAt: Date.now() }
  } finally {
    clearTimeout(timer)
    release()
  }
}

function notify(url: string): void {
  for (const listener of subscribers.get(url) ?? []) {
    listener()
  }
}

// Starts (or joins, if already running) the fetch for `url`. Resolves/rejects for every caller
// sharing the same in-flight request, and additionally notifies anyone subscribed via `subscribe`
// below - the latter is what lets a background revalidation update components that are already
// mounted and showing the stale entry.
function getQueuedThumbnail(url: string): Promise<CacheEntry> {
  let promise = inFlight.get(url)
  if (!promise) {
    const controller = new AbortController()
    controllers.set(url, controller)
    const startedIn = generation
    promise = fetchQueued(url, controller)
      .then((entry) => {
        if (startedIn === generation) store(url, entry)
        return entry
      })
      .finally(() => {
        inFlight.delete(url)
        controllers.delete(url)
      })
    inFlight.set(url, promise)
  }
  return promise
}

// Fire-and-forget background refresh of an already-cached, stale entry. A no-op if one is already
// running (the initial fetch, or a previous revalidation still in flight) - `getQueuedThumbnail`'s
// dedupe covers that, this just avoids scheduling a redundant call.
function revalidate(url: string): void {
  if (inFlight.has(url)) {
    return
  }
  getQueuedThumbnail(url).catch(() => {
    // The consumer already has the stale entry on screen - a failed background refresh isn't worth
    // surfacing as a new failure state, it'll just retry next time the component (re)subscribes.
  })
}

function subscribe(url: string, listener: () => void): void {
  let set = subscribers.get(url)
  if (!set) {
    set = new Set()
    subscribers.set(url, set)
  }
  set.add(listener)
}

function unsubscribe(url: string, listener: () => void): void {
  const set = subscribers.get(url)
  if (!set) {
    return
  }
  set.delete(listener)
  if (set.size > 0) {
    return
  }
  subscribers.delete(url)
  // No one left waiting on this URL *right now* - but don't abort synchronously: React StrictMode
  // (and fast remounts in general) can unsubscribe the outgoing instance and subscribe the incoming
  // one for the same URL back-to-back in the same tick, and a synchronous abort() here would poison
  // the shared in-flight request before the new subscriber's own call ever gets a chance to reuse it
  // (the request would still complete over the network - hence a stray 304 in devtools - but reject
  // on our side with AbortError, leaving the new subscriber stuck on the failed placeholder).
  // Deferring one microtask lets that resubscribe happen first; if the URL is genuinely orphaned by
  // the time this runs, abort it so it stops occupying a concurrency slot other screens need.
  queueMicrotask(() => {
    if (!subscribers.has(url)) {
      controllers.get(url)?.abort()
    }
  })
}

// Drops every cached thumbnail and cancels the ones still loading. Called whenever a session ends
// or begins (auth/AuthProvider.tsx): the cache is per tab, not per account, so without this the
// next account to log in on the same tab would be served the previous one's private photos.
export function clearThumbnailCache(): void {
  generation++
  for (const controller of controllers.values()) controller.abort()
  for (const entry of cache.values()) URL.revokeObjectURL(entry.objectUrl)
  cache.clear()
}

interface QueuedThumbnail {
  url: string | null
  failed: boolean
}

// Fetches `url` through the dedupe+concurrency queue above instead of letting an `<img src>` hit
// the network directly - that's the only way a fixed concurrency cap can actually apply, since a
// plain `<img>` fires its request immediately, with no chance for a semaphore to hold it back.
//
// Returns `{ url: null, failed: false }` while waiting on a first-ever fetch - the caller keeps
// showing its existing loading placeholder. Once cached (fresh or stale), `url` is an object URL
// ready to use as `src` immediately, and stays that way even while a stale entry silently
// revalidates in the background - the caller only ever sees the swap once a newer copy lands, never
// a loading state for something it's already shown once this session. `url` is read straight from
// the cache on every render, so it always belongs to the url asked for - never, for a render, to
// the previous one. On failure, `failed` is true - a fetch error never reaches an `<img onError>`
// (the `<img>` isn't the one making the request), so this is the only way the caller's own
// failed-placeholder state can find out; wire it in directly instead of an `onError` handler.
//
// `failed` only goes true once the whole retry budget is spent: a fetch that fails or times out is
// retried first, silently, under the same policy as every other image (retryBudget.ts). `retry`
// re-runs the whole thing with a fresh budget, for a caller that offers the player a button; a
// caller that shows only a placeholder can ignore it.
export function useQueuedThumbnail(url: string | null): QueuedThumbnail & { retry: () => void } {
  const subscribeToUrl = useCallback(
    (onChange: () => void) => {
      if (!url) return () => {}
      subscribe(url, onChange)
      return () => unsubscribe(url, onChange)
    },
    [url],
  )
  const objectUrl = useSyncExternalStore(subscribeToUrl, () =>
    url ? (cache.get(url)?.objectUrl ?? null) : null,
  )
  const { state, loaded, attemptFailed, retry } = useRetryBudget(url)

  // One attempt per generation: a cached copy (fresh, or stale and refreshed in the background)
  // settles it on the spot, anything else goes through the queue.
  useEffect(() => {
    if (!url || state.status !== "loading" || state.retryScheduled) return
    const existing = cache.get(url)
    if (existing) {
      touch(url, existing)
      loaded()
      if (Date.now() - existing.fetchedAt >= FRESH_MS) {
        revalidate(url)
      }
      return
    }
    // An answer for an attempt this component has moved on from (another url, or unmounted) must
    // not be counted against the current one.
    let current = true
    getQueuedThumbnail(url).then(
      () => {
        if (current) loaded()
      },
      () => {
        if (current) attemptFailed()
      },
    )
    return () => {
      current = false
    }
  }, [url, state.generation, state.status, state.retryScheduled, loaded, attemptFailed])

  return { url: objectUrl, failed: state.status === "failed" && !objectUrl, retry }
}
