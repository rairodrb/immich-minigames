import { useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  )
}

// A small pill over every screen while the device reports no connection, so a request that's
// about to fail (or a spinner that won't resolve) has an explanation before it happens.
// navigator.onLine can only prove "offline"; "online" just means some network is up.
export function OfflineBanner() {
  const { t } = useTranslation()
  const online = useOnline()
  if (online) return null
  return (
    // <output> is a live status region: screen readers announce the change too.
    <output className="pointer-events-none fixed top-[calc(4.5rem_+_env(safe-area-inset-top))] left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-app-bg shadow-card md:top-[calc(5.5rem_+_env(safe-area-inset-top))]">
      {t("common.offlineBanner")}
    </output>
  )
}
