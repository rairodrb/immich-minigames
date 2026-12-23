import { useTranslation } from "react-i18next"

// Days in a row with at least one daily finished. Greyed out while today still has none: the streak
// is alive, but it's lost if the day ends like this. Renders nothing without a streak.
export function DailyStreakBadge({
  streak,
  playedToday,
}: {
  streak: number
  playedToday: boolean
}) {
  const { t } = useTranslation()
  if (streak <= 0) return null
  const label = playedToday
    ? t("daily.streak", { count: streak })
    : `${t("daily.streak", { count: streak })}. ${t("daily.streakPending")}`
  return (
    <span
      title={label}
      className={`flex flex-none items-center gap-0.5 rounded-full bg-badge-bg px-2.5 py-1.5 font-mono text-sm leading-none font-bold text-badge-value ${playedToday ? "" : "opacity-70 grayscale"}`}
    >
      <span aria-hidden="true">🔥{streak}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}
