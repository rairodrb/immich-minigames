import { useTranslation } from "react-i18next"
import { Link, Navigate } from "react-router-dom"

import { useAuth } from "../auth/useAuth"
import { AdminGamesSection } from "./AdminGamesSection"
import { AdminInvitesSection } from "./AdminInvitesSection"
import { AdminReportsLink } from "./AdminReportsLink"
import { AdminUsersSection } from "./AdminUsersSection"
import { AdminWorkersSection } from "./AdminWorkersSection"
import { SettingAccordion } from "./SettingAccordion"
import { ChevronLeftIcon } from "../games/shared/icons"
import { useGoBack } from "../useGoBack"

// Visual reference: the user's own Immich instance's /admin/system-settings (immich-admin-front.png/
// .htm, plus basic.png where they relabeled one of Immich's own setting cards to show exactly this
// shape - stacked SettingAccordion cards, "Juegos" expanding into one nested, icon-less accordion
// per game). No left sidebar - unlike Immich's Users/Jobs/Settings split (separate pages), our two
// categories are both accordions on this one page, matching what the user asked for directly.
export function AdminPage() {
  const { t } = useTranslation()
  const goBack = useGoBack("/")
  const { user } = useAuth()

  // No "logged in?" check here - RequireAuth (App.tsx) already guarantees a
  // session before this page mounts. is_admin is a different concern (authorization, not
  // authentication) RequireAuth doesn't - and shouldn't - handle, so this check stays.
  if (!user) return null
  if (!user.is_admin) return <Navigate to="/" replace />

  return (
    <div className="min-h-page bg-app-bg">
      <header className="sticky top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center px-6 md:px-10">
          <Link
            to="/"
            // Steps back instead of pushing "/" again, but keeps the real href (open in new tab).
            onClick={(e) => {
              e.preventDefault()
              goBack()
            }}
            className="flex items-center gap-2 rounded-full py-2 pr-3 pl-2 text-sm font-semibold text-body transition-colors hover:bg-hover-tint"
          >
            <ChevronLeftIcon className="block shrink-0" />
            {/* "Back"/"Volver" have no descenders, so their glyphs sit in the top portion of the
                text line box - centering that box against the (fully symmetric) icon box via
                items-center alone still reads as "text sits higher than the icon". Nudge the text
                down slightly to align their optical centers instead of their box centers. */}
            <span className="translate-y-[1px]">{t("common.back")}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        <SettingAccordion title={t("admin.users.title")} description={t("admin.users.description")}>
          <AdminUsersSection />
        </SettingAccordion>

        <SettingAccordion
          title={t("admin.invites.title")}
          description={t("admin.invites.description")}
        >
          <AdminInvitesSection />
        </SettingAccordion>

        <SettingAccordion
          title={t("admin.workers.title")}
          description={t("admin.workers.description")}
        >
          <AdminWorkersSection />
        </SettingAccordion>

        <AdminReportsLink />

        {/* Each game is now its own top-level accordion (AdminGamesSection renders
            one per GAME_CATALOG entry itself), replacing the single shared "Juegos" wrapper. */}
        <AdminGamesSection />
      </main>
    </div>
  )
}
