import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { BackButton } from "../games/shared/BackButton"
import { LeaderboardTitleNav } from "./LeaderboardTitleNav"
import type { LeaderboardNav } from "./leaderboardNav"

// The page around a ranking, shared by menu/LeaderboardPage.tsx and menu/DailyLeaderboardPage.tsx:
// which board it is, how to get to the others, and that page's own filter (a time window or a day).
export function LeaderboardLayout({
  onBack,
  nav,
  gameTitle,
  modeTitle,
  filter,
  children,
}: {
  onBack: () => void
  nav: LeaderboardNav | null
  gameTitle: string
  modeTitle: string
  filter: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="min-h-page bg-app-bg px-4 pt-[calc(5rem_+_env(safe-area-inset-top))] pb-10 md:px-10">
      <BackButton label={t("common.back")} onClick={onBack} />

      <main className="mx-auto flex w-full max-w-xl flex-col items-center gap-5">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-sm font-semibold text-muted">{t("leaderboard.title")}</h1>
          <LeaderboardTitleNav nav={nav} gameTitle={gameTitle} modeTitle={modeTitle} />
        </div>

        <div className="w-full max-w-sm">{filter}</div>

        <div className="w-full rounded-3xl border border-line bg-surface p-3 shadow-card md:p-5">
          {children}
        </div>
      </main>
    </div>
  )
}
