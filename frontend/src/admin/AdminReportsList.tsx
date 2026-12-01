import { useState } from "react"
import { useTranslation } from "react-i18next"

import { queryKeys } from "../api/queryClient"
import { listReports } from "../api/reports"
import type { AdminReportOut, ReportEntity } from "../api/types/reports"
import { AdminReportRow } from "./AdminReportRow"
import { useInfiniteAdminList } from "./useInfiniteAdminList"

interface AdminReportsListProps {
  entityType: ReportEntity
}

// One entity_type's paginated report list (one of the three stacked sections in
// AdminReportsPage.tsx) - infinite-scroll paginated (see useInfiniteAdminList.ts), same ~5-row
// scroll box convention as AdminInvitesSection.tsx.
export function AdminReportsList({ entityType }: AdminReportsListProps) {
  const { t } = useTranslation()
  const [solved, setSolved] = useState(false)
  const {
    items: reports,
    error,
    loadingMore,
    containerRef,
    onScroll,
    updateItems: updateReports,
    // `solved` is part of the key, so toggling it switches to that list (fetching page 1 the
    // first time) with no reload of its own.
  } = useInfiniteAdminList<AdminReportOut>(
    queryKeys.adminReports(entityType, solved),
    (offset, limit) => listReports(entityType, solved, { offset, limit }),
  )

  function handleResolved(updated: AdminReportOut) {
    updateReports((reports) => reports.map((r) => (r.id === updated.id ? updated : r)))
  }

  return (
    <div>
      <label className="flex items-center gap-2.5 text-sm font-semibold text-body">
        <input
          type="checkbox"
          checked={solved}
          onChange={(e) => setSolved(e.target.checked)}
          className="h-4 w-4 accent-primary"
        />
        {t("admin.reports.showSolved")}
      </label>

      {error && <p className="mt-3 text-sm font-semibold text-rose-600">{error}</p>}

      {!reports ? (
        <p className="mt-3 text-sm text-faint">{t("admin.reports.loading")}</p>
      ) : reports.length === 0 ? (
        <p className="mt-3 text-sm text-faint">{t("admin.reports.empty")}</p>
      ) : (
        <div
          ref={containerRef}
          onScroll={onScroll}
          className="mt-3 max-h-[350px] overflow-y-auto overscroll-contain"
        >
          {reports.map((report) => (
            <AdminReportRow key={report.id} report={report} onResolved={handleResolved} />
          ))}
          {loadingMore && <p className="mt-2 text-sm text-faint">{t("admin.reports.loading")}</p>}
        </div>
      )}
    </div>
  )
}
