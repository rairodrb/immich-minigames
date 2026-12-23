import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { PinnedHeader } from "./PinnedHeader"

// The logo bar on phones, on every page of the main navigation - same shape as Immich's own top
// header. `action` goes at its right end. From `md:` up the logo
// sits at the top of menu/NavLayout.tsx's sidebar instead.
export function AppHeader({ action }: { action?: ReactNode }) {
  const { t } = useTranslation()

  return (
    <div className="md:hidden">
      <PinnedHeader>
        <div className="flex h-16 items-center justify-between px-6">
          <div className="flex items-center gap-2">
            <img src="/logo.svg" alt="" className="h-12 w-12" />
            <span className="text-xl font-bold text-ink">{t("appHeader.title")}</span>
          </div>
          {action}
        </div>
      </PinnedHeader>
    </div>
  )
}
