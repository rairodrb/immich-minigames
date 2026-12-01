// A deploy replaces every hashed chunk, so a tab still running the previous bundle asks for chunk
// names that no longer exist on the server (a lazy route, a game, a language). With the service
// worker in front its own precache still holds them (see pwa/register.ts), but without one - plain
// http://, or before it ever installed - that import() just 404s. Vite reports it as a
// `vite:preloadError` event; reloading picks up the new bundle, whose chunk names do exist.
//
// Once per window of time, not unconditionally: if the chunk is missing for some other reason, the
// reloaded page fails the same way, and an endless reload loop is worse than the error screen
// (RouteErrorBoundary) the failure falls through to instead.
const RELOAD_GUARD_KEY = "minigames-preload-error-reload"
const RELOAD_GUARD_MS = 10_000

export function shouldReloadForPreloadError(
  now: number,
  storage: Pick<Storage, "getItem" | "setItem">,
) {
  const last = Number(storage.getItem(RELOAD_GUARD_KEY))
  if (Number.isFinite(last) && now - last < RELOAD_GUARD_MS) return false
  storage.setItem(RELOAD_GUARD_KEY, String(now))
  return true
}

export function installPreloadErrorReload(): void {
  window.addEventListener("vite:preloadError", (event) => {
    let reload: boolean
    try {
      reload = shouldReloadForPreloadError(Date.now(), sessionStorage)
    } catch {
      // sessionStorage can throw (storage disabled) - without the guard, don't risk a loop.
      reload = false
    }
    if (!reload) return
    // Keeps Vite from rethrowing the error: the page is about to be replaced anyway.
    event.preventDefault()
    window.location.reload()
  })
}
