/// <reference lib="webworker" />
export type {}
declare const self: ServiceWorkerGlobalScope

import { clientsClaim } from "workbox-core"
import { cleanupOutdatedCaches, precacheAndRoute } from "workbox-precaching"
import { registerRoute } from "workbox-routing"
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from "workbox-strategies"
import { ExpirationPlugin } from "workbox-expiration"
import type { WorkboxPlugin } from "workbox-core"
import { urlBase64ToUint8Array } from "./pwa/base64"
import { API_CACHE_NAME } from "./pwa/cacheNames"
import { SKIP_WAITING_MESSAGE } from "./pwa/messages"
import {
  isConfigPath,
  isHashedAssetPath,
  isStaticAssetPath,
  isThumbnailPath,
} from "./pwa/routeMatchers"

// A new deploy's worker installs and then stays `waiting` - the old one keeps serving its own
// precache, so a tab mid-game can still import() any chunk it references. The page asks it to
// activate only at a moment where reloading can't interrupt a round (see pwa/register.ts).
self.addEventListener("message", (event) => {
  if (event.data?.type === SKIP_WAITING_MESSAGE) {
    self.skipWaiting()
  }
})
clientsClaim()

const STATIC_CACHE = "minigames-static-v1"
const SHELL_CACHE = "minigames-shell-v1"
const LAZY_ASSET_CACHE = "minigames-lazy-assets-v1"

// How long a thumbnail request may wait for the server to start answering (response headers) -
// not for the whole download, see networkTimeoutPlugin. Shorter than the page's own per-attempt
// budget (games/shared/imageLoading.ts's IMAGE_TIMEOUT_MS) so a request that goes nowhere surfaces
// as a plain network error the <img> can react to, instead of the page having to wait out its own
// timer for something this worker already knows is dead.
const THUMBNAIL_NETWORK_TIMEOUT_MS = 6_000

// A response the page can safely be handed while a copy of it is also being written to the cache.
//
// Workbox's CacheFirst fetches, calls response.clone(), returns one branch to the page and writes
// the other - and those two branches are a tee over the *network* stream. If they drain at
// different speeds the page's branch can end up stalled even though the cache's branch completed,
// which is exactly the reported bug: a photo stuck on its spinner forever, that appears instantly
// the moment its element is remounted, because by then the bytes are sitting in Cache Storage.
//
// Draining the body here, before Workbox ever sees the response, means the clone it takes
// afterwards is a copy of an in-memory blob rather than a live stream, and neither side can hold
// up the other. It costs the (already small) progressive rendering of a JPEG that this app never
// relied on.
const bufferBeforeCloningPlugin: WorkboxPlugin = {
  fetchDidSucceed: async ({ response }) => {
    // Anything that isn't a plain 200 is passed straight through: a 304 (the page's own
    // If-None-Match, forwarded by this worker) is a null-body status, and constructing a Response
    // with a body for one of those throws.
    if (response.status !== 200) {
      return response
    }
    const blob = await response.blob()
    return new Response(blob, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  },
}

// Workbox exposes networkTimeoutSeconds on NetworkFirst but not on CacheFirst, so the bound goes
// on the request itself. It only covers the wait for the response headers - once they arrive the
// timer is cleared and the body downloads for as long as it takes. A deadline on the whole
// transfer would abort a large preview that's arriving slowly but steadily, and the retry would
// start it over from zero and hit the same deadline again, forever. `state` is Workbox's
// per-plugin, per-request scratch object, shared by all the callbacks of one fetch.
const networkTimeoutPlugin: WorkboxPlugin = {
  requestWillFetch: async ({ request, state }) => {
    const controller = new AbortController()
    if (state) {
      state.timer = setTimeout(() => controller.abort(), THUMBNAIL_NETWORK_TIMEOUT_MS)
    }
    // Combined with the request's own signal, not in place of it: that one aborts when the page
    // drops the <img> that asked for this, and replacing it would keep downloading (and counting
    // against the backend's thumbnail rate limit) a photo nobody is waiting for anymore. Older
    // browsers without AbortSignal.any just keep the timeout alone, as before.
    const signal =
      typeof AbortSignal.any === "function"
        ? AbortSignal.any([request.signal, controller.signal])
        : controller.signal
    return new Request(request, { signal })
  },
  fetchDidSucceed: async ({ response, state }) => {
    clearTimeout(state?.timer)
    return response
  },
  fetchDidFail: async ({ state }) => {
    clearTimeout(state?.timer)
  },
}

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// Every client-routed path serves the identical index.html (nginx's `try_files $uri /index.html`,
// vite dev server's history fallback), so all navigations are pinned to one cache entry instead of
// one per visited path - otherwise a path visited only once online would 404 offline even though
// every other path already has a usable shell cached.
//
// Not every navigation is to the app, though: "open image in new tab" on a thumbnail navigates to
// /api/v1/..., and the same on a static file (the logo, say) to that file. /api/ is left out of the
// route entirely, and anything else only replaces the cached shell when it really is HTML - one
// stray JPEG stored under that fixed key would otherwise *be* the app on the next offline start.
registerRoute(
  ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/api/"),
  new NetworkFirst({
    cacheName: SHELL_CACHE,
    // Without this, opening the app on a bad connection waits on the network before it will fall
    // back to the shell it already has cached - so the app hangs on a blank screen rather than
    // starting offline-first, which is the entire point of caching the shell.
    networkTimeoutSeconds: 4,
    plugins: [
      {
        cacheKeyWillBeUsed: async () => `${self.location.origin}/index.html`,
        cacheWillUpdate: async ({ response }) =>
          response.ok && (response.headers.get("content-type") ?? "").includes("text/html")
            ? response
            : null,
      },
    ],
  }),
)

registerRoute(
  ({ url }) => url.origin === self.location.origin && isStaticAssetPath(url.pathname),
  new StaleWhileRevalidate({ cacheName: STATIC_CACHE }),
)

// The hashed files deliberately kept out of the precache (vite.config.ts's globIgnores): MapLibre,
// non-latin font subsets. Precached ones never reach this route - precacheAndRoute above answers
// them first. CacheFirst is safe because the filename changes whenever the content does; the
// expiration only stops old deploys' copies from piling up.
registerRoute(
  ({ url }) => url.origin === self.location.origin && isHashedAssetPath(url.pathname),
  new CacheFirst({
    cacheName: LAZY_ASSET_CACHE,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 30 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  }),
)

registerRoute(
  ({ url }) => isThumbnailPath(url.pathname),
  new CacheFirst({
    cacheName: API_CACHE_NAME,
    plugins: [
      // Before bufferBeforeCloningPlugin: fetchDidSucceed runs in plugin order, and the timer has to
      // be cleared before that one starts reading the body.
      networkTimeoutPlugin,
      bufferBeforeCloningPlugin,
      // maxAgeSeconds, not StaleWhileRevalidate: the *image* behind a thumbnail id can change
      // (Immich picks a new featured face, an album cover changes, an asset gets rotated/edited),
      // so CacheFirst alone would keep serving a stale one indefinitely until the 300-entry LRU
      // happened to evict it. 14 days bounds that staleness without paying a network request per
      // thumbnail on every load, which is the entire reason this cache exists.
      new ExpirationPlugin({
        maxEntries: 300,
        maxAgeSeconds: 14 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  }),
)

registerRoute(
  ({ url }) => isConfigPath(url.pathname),
  new StaleWhileRevalidate({ cacheName: API_CACHE_NAME }),
)

// Every other /api/v1/* route (daily, games, leaderboard, records, reports, auth, admin) is
// deliberately left unregistered - live per-user data that the in-memory query cache
// (api/queryClient.ts) already serves stale-while-revalidate, which is where that belongs for data
// that must not survive a logout on disk.

interface PushPayload {
  title: string
  body: string
  url: string
  tag: string
}

// The payload is plain {title, body, url, tag} JSON composed server-side (services/notifications/
// sender.py) - this stays deliberately dumb (no per-notification-type logic) so a future 5th
// notification is backend-only work, never a new SW version every device has to pick up.
self.addEventListener("push", (event) => {
  if (!event.data) return
  let payload: PushPayload
  try {
    payload = event.data.json()
  } catch {
    return
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      data: { url: payload.url },
    }),
  )
})

// tag-replaced notifications of the same type instead of stacking; a click focuses an already-open
// tab on that same URL before falling back to opening a new one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const rawUrl = (event.notification.data as { url?: string } | undefined)?.url ?? "/"
  // The backend sends a path ("/"), while client.url is always absolute - resolved against this
  // origin first, or the comparison below could never match and every click opened a new window.
  // Anything resolving to another origin is replaced by the app's root: this worker only ever
  // opens its own app.
  let target: URL
  try {
    target = new URL(rawUrl, self.location.origin)
  } catch {
    target = new URL("/", self.location.origin)
  }
  if (target.origin !== self.location.origin) {
    target = new URL("/", self.location.origin)
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === target.href && "focus" in client) return client.focus()
      }
      return self.clients.openWindow(target.href)
    }),
  )
})

// Fires when the browser rotates a subscription on its own (expiry, or a browser-driven refresh)
// - without this, the new endpoint is never registered anywhere and the device silently stops
// receiving notifications until someone notices and re-activates by hand. The old endpoint needs
// no explicit cleanup here: it's already dead at the push service by the time this fires, so the
// next scheduled send against it 404/410s and sender.py's existing dead-subscription handling
// removes the row, same as any other stale device. Worth the one exception to this file's
// otherwise-dumb-SW convention because it's the one thing that can't be handled from the backend
// or the open app - the browser only ever tells the SW.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    fetch("/api/v1/config")
      .then((res) => res.json())
      .then((config: { push_public_key: string | null }) =>
        config.push_public_key
          ? self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(config.push_public_key),
            })
          : null,
      )
      .then((subscription) => {
        const json = subscription?.toJSON()
        if (!json?.endpoint || !json.keys?.p256dh || !json.keys?.auth) return
        return fetch("/api/v1/notifications/subscriptions", {
          method: "POST",
          // X-Requested-With: required by the backend's CSRF check, see api/client.ts.
          headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
          body: JSON.stringify({
            endpoint: json.endpoint,
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          }),
        })
      })
      .catch(() => {}),
  )
})
