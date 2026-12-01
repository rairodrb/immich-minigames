import { useCallback, useEffect, useState } from "react"

import { IMAGE_TIMEOUT_MS, MAX_IMAGE_ATTEMPTS, retryDelayMs } from "./imageLoading"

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
const subscribers = new Map<string, Set<(entry: CacheEntry) => void>>()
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
  notify(url, entry)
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

function notify(url: string, entry: CacheEntry): void {
  for (const listener of subscribers.get(url) ?? []) {
    listener(entry)
  }
}

// Starts (or joins, if already running) the fetch for `url`. Resolves/rejects for every caller
// sharing the same in-flight request, and additionally pushes successful results to anyone
// subscribed via `subscribe` below - the latter is what lets a background revalidation update
// components that are already mounted and showing the stale entry.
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

function subscribe(url: string, listener: (entry: CacheEntry) => void): void {
  let set = subscribers.get(url)
  if (!set) {
    set = new Set()
    subscribers.set(url, set)
  }
  set.add(listener)
}

function unsubscribe(url: string, listener: (entry: CacheEntry) => void): void {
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

const IDLE: QueuedThumbnail = { url: null, failed: false }

// What a url can show before its own effect has run: the cached copy if there is one.
function fromCache(src: string | null): QueuedThumbnail {
  const cached = src ? cache.get(src) : undefined
  return cached ? { url: cached.objectUrl, failed: false } : IDLE
}

// Fetches `url` through the dedupe+concurrency queue above instead of letting an `<img src>` hit
// the network directly - that's the only way a fixed concurrency cap can actually apply, since a
// plain `<img>` fires its request immediately, with no chance for a semaphore to hold it back.
//
// Returns `{ url: null, failed: false }` while waiting on a first-ever fetch - the caller keeps
// showing its existing loading placeholder. Once cached (fresh or stale), `url` is an object URL
// ready to use as `src` immediately, and stays that way even while a stale entry silently
// revalidates in the background - the caller only ever sees the swap once a newer copy lands, never
// a loading state for something it's already shown once this session. On failure, `failed` is
// true - a fetch error never reaches an `<img onError>` (the `<img>` isn't the one making the
// request), so this is the only way the caller's own failed-placeholder state can find out; wire it
// in directly instead of an `onError` handler.
//
// `failed` only goes true once the whole retry budget is spent: a fetch that fails or times out is
// retried MAX_IMAGE_ATTEMPTS times first, silently, after the same backoff as the <img> path in
// imageLoading.ts (retryDelayMs - never on the spot, so a rate-limited 429 doesn't burn the whole
// budget in milliseconds). `retry` re-runs the
// whole thing with a fresh budget, for a caller that offers the player a button; a caller that
// shows only a placeholder can ignore it.
export function useQueuedThumbnail(url: string | null): QueuedThumbnail & { retry: () => void } {
  // Seeded from the cache, not IDLE: a component mounting for a photo already shown this session
  // (MoreOrLess's candidate becoming the next reference, say) would otherwise paint one frame of
  // its placeholder before the effect below hands it the very same cached copy.
  //
  // `forUrl` records which url the state belongs to. When `url` changes on a mounted component,
  // the render before the effect below catches up would otherwise still show the *previous* url's
  // image (a Trivium round's face, under the next round's question) - a mismatch is read as the
  // new url's cached copy or a placeholder instead.
  const [state, setState] = useState<QueuedThumbnail & { forUrl: string | null }>(() => ({
    ...fromCache(url),
    forUrl: url,
  }))
  // Bumped by `retry` to re-run the effect below with a clean slate. A new `url` does that on its
  // own, so this only ever exists for a manual retry of the same one.
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    setState({ ...IDLE, forUrl: url })
    if (!url) {
      return
    }

    let cancelled = false
    const applyEntry = (entry: CacheEntry) => {
      if (!cancelled) {
        setState({ url: entry.objectUrl, failed: false, forUrl: url })
      }
    }
    subscribe(url, applyEntry)

    const existing = cache.get(url)
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    if (existing) {
      touch(url, existing)
      applyEntry(existing)
      if (Date.now() - existing.fetchedAt >= FRESH_MS) {
        revalidate(url)
      }
    } else {
      // The budget lives here rather than in state on purpose: one effect run is one budget, so a
      // new url (or a manual retry) starts over without any extra bookkeeping.
      let spent = 0
      const attempt = () => {
        getQueuedThumbnail(url).catch(() => {
          if (cancelled) {
            return
          }
          spent++
          if (spent < MAX_IMAGE_ATTEMPTS) {
            retryTimer = setTimeout(attempt, retryDelayMs(spent))
          } else {
            setState({ url: null, failed: true, forUrl: url })
          }
        })
      }
      attempt()
    }

    return () => {
      cancelled = true
      clearTimeout(retryTimer)
      unsubscribe(url, applyEntry)
    }
  }, [url, retryNonce])

  const retry = useCallback(() => setRetryNonce((nonce) => nonce + 1), [])

  const current = state.forUrl === url ? state : fromCache(url)
  return { url: current.url, failed: current.failed, retry }
}
