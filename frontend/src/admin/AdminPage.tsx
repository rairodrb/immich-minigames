import { useTranslation } from "react-i18next"
import { Navigate } from "react-router-dom"

import { useAuth } from "../auth/useAuth"
import { AdminGamesSection } from "./AdminGamesSection"
import { AdminInvitesSection } from "./AdminInvitesSection"
import { AdminReportsLink } from "./AdminReportsLink"
import { AdminUsersSection } from "./AdminUsersSection"
import { AdminWorkersSection } from "./AdminWorkersSection"
import { SettingAccordion } from "./SettingAccordion"
import { SubPageLayout } from "../menu/SubPageLayout"

// Visual reference: the user's own Immich instance's /admin/system-settings (immich-admin-front.png/
// .htm, plus basic.png where they relabeled one of Immich's own setting cards to show exactly this
// shape - stacked SettingAccordion cards, "Juegos" expanding into one nested, icon-less accordion
// per game). No left sidebar - unlike Immich's Users/Jobs/Settings split (separate pages), our two
// categories are both accordions on this one page, matching what the user asked for directly.
export function AdminPage() {
  const { t } = useTranslation()
  const { user } = useAuth()

  // No "logged in?" check here - RequireAuth (App.tsx) already guarantees a
  // session before this page mounts. is_admin is a different concern (authorization, not
  // authentication) RequireAuth doesn't - and shouldn't - handle, so this check stays.
  if (!user) return null
  if (!user.is_admin) return <Navigate to="/" replace />

  return (
    <SubPageLayout parent="/profile">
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
    </SubPageLayout>
  )
}
