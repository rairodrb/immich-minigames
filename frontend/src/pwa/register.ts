import { SKIP_WAITING_MESSAGE } from "./messages"

// Registration is gated on the feature-detect itself: `serviceWorker` in `navigator` is only
// true in a secure context (https:// or localhost), so this silently no-ops everywhere else
// instead of throwing.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

// vite-plugin-pwa's own dev server middleware only serves the dev-mode worker at this exact
// path+query (vite.config.ts's devOptions.enabled: true) - the built prod sw.js lives at the
// plain /sw.js this plugin's own filename option produces.
const SW_URL = import.meta.env.DEV ? "/dev-sw.js?dev-sw" : "/sw.js"

// `type: "module"` is required for the dev worker (served as real unbundled ES modules through
// Vite's module graph) but must NOT be passed for the built prod one, even though dist/sw.js
// itself has no top-level import/export left after the build and would run fine either way: the
// browser rejects register() based on the `type` option itself, before it ever looks at the
// file's content, and a browser without module-worker support (Firefox lagged here the longest)
// would then get no service worker at all - no offline cache, no push - failing silently, since
// the .catch() below only logs to the console.
const SW_REGISTRATION_OPTIONS: RegistrationOptions | undefined = import.meta.env.DEV
  ? { type: "module" }
  : undefined

// Updates are silent but deferred: a new deploy's worker waits (sw.ts no longer calls
// skipWaiting() on its own) until this tab reaches a moment where a reload can't land in the
// middle of a round - page load, a route change (useApplyUpdateOnNavigate.ts) or the app going to
// the background. Only then is it told to activate, and the reload that follows is what keeps
// the tab from resolving chunk hashes the new worker's precache no longer has.
let registration: ServiceWorkerRegistration | null = null
// This tab sent SKIP_WAITING, so the controllerchange it causes should reload right away.
let updateRequested = false
// Another tab activated the new worker: this one still runs the old bundle and reloads at its own
// next safe moment instead of immediately.
let reloadPending = false
let reloading = false

function reload(): void {
  if (reloading) return
  reloading = true
  window.location.reload()
}

// Called at every "safe" moment. No-op when there's no update waiting.
export function applyPendingUpdate(): void {
  if (reloadPending) {
    reload()
    return
  }
  const waiting = registration?.waiting
  if (!waiting || updateRequested) return
  updateRequested = true
  waiting.postMessage({ type: SKIP_WAITING_MESSAGE })
}

export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(SW_URL, SW_REGISTRATION_OPTIONS)
      .then((reg) => {
        registration = reg
        // A worker that was already waiting when the page loaded: nothing is in progress yet.
        applyPendingUpdate()

        let lastUpdateCheck = Date.now()
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "hidden") {
            applyPendingUpdate()
            return
          }
          const now = Date.now()
          if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL_MS) return
          lastUpdateCheck = now
          reg.update().catch(() => {})
        })
      })
      .catch((error: unknown) => {
        console.error("Service worker registration failed", error)
      })
  })

  // The very first install also fires controllerchange (clientsClaim() taking over a page that
  // had no worker), but that page was loaded straight from the network - nothing to refresh.
  let controlled = navigator.serviceWorker.controller !== null
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) {
      controlled = true
      return
    }
    if (updateRequested) {
      reload()
    } else {
      reloadPending = true
    }
  })
}
