import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

// The logo bar on phones, on every page of the main navigation - same shape as Immich's own top
// header. `action` goes at its right end. From `md:` up the logo
// sits at the top of menu/NavLayout.tsx's sidebar instead.
//
// The surface background extends up through `env(safe-area-inset-top)` (needs `viewport-fit=cover`
// in index.html's viewport meta) so it fills the notch/Dynamic Island area on iPhone instead of
// leaving a gap of app-bg color above the bar - the visible h-16 row stays centered below that.
// Sticky (like Immich's own fixed header) so scrolling doesn't slide content into the notch; the
// overscroll rubber-band area above it is handled by index.css's html background gradient instead,
// since sticky elements travel with the page during the bounce.
export function AppHeader({ action }: { action?: ReactNode }) {
  const { t } = useTranslation()

  return (
    <header className="md:hidden sticky top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
      <div className="flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-2">
          <img src="/logo.svg" alt="" className="h-12 w-12" />
          <span className="text-xl font-bold text-ink">{t("appHeader.title")}</span>
        </div>
        {action}
      </div>
    </header>
  )
}
