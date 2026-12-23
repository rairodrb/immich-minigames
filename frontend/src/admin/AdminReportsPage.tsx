import { useTranslation } from "react-i18next"
import { Navigate } from "react-router-dom"

import { ReportEntity } from "../api/types/reports"
import { useAuth } from "../auth/useAuth"
import { AdminReportsList } from "./AdminReportsList"
import { SubPageLayout } from "../menu/SubPageLayout"

// The three stacked report lists (asset/person/album) - see AdminReportsList.tsx. Stacked, not in
// three columns: the scrollable-box pattern already used for users/invites works the same on
// mobile and desktop, three columns wouldn't.
export function AdminReportsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()

  if (!user) return null
  if (!user.is_admin) return <Navigate to="/" replace />

  return (
    <SubPageLayout parent="/admin" title={t("admin.reports.title")}>
      <section className="mt-6">
        <h2 className="font-medium text-primary">{t("admin.reports.sections.asset")}</h2>
        <div className="mt-3">
          <AdminReportsList entityType={ReportEntity.Asset} />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-medium text-primary">{t("admin.reports.sections.person")}</h2>
        <div className="mt-3">
          <AdminReportsList entityType={ReportEntity.Person} />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="font-medium text-primary">{t("admin.reports.sections.album")}</h2>
        <div className="mt-3">
          <AdminReportsList entityType={ReportEntity.Album} />
        </div>
      </section>
    </SubPageLayout>
  )
}
