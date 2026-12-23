import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { ChevronLeftIcon } from "../games/shared/icons"
import { useGoBack } from "../useGoBack"

// A page reached from another one rather than from the navigation (settings, the admin panel,
// editing the profile...): its header is the way back to `parent`.
export function SubPageLayout({
  parent,
  title,
  children,
}: {
  parent: string
  title?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const goBack = useGoBack(parent)

  return (
    <div className="min-h-page bg-app-bg">
      <header className="sticky top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center px-6 md:px-10">
          <Link
            to={parent}
            // Steps back instead of pushing the parent again, but keeps the real href (open in new tab).
            onClick={(e) => {
              e.preventDefault()
              goBack()
            }}
            className="flex items-center gap-2 rounded-full py-2 pr-3 pl-2 text-sm font-semibold text-body transition-colors hover:bg-hover-tint"
          >
            <ChevronLeftIcon className="block shrink-0" />
            {/* "Back"/"Volver" have no descenders, so centering the text's line box against the icon
                still reads as sitting too high. The nudge aligns their optical centers instead. */}
            <span className="translate-y-[1px]">{t("common.back")}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        {title && <h1 className="text-2xl font-bold text-ink">{title}</h1>}
        {children}
      </main>
    </div>
  )
}
