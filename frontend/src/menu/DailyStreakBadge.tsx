import { useTranslation } from "react-i18next"

// Days in a row this daily has been finished. The flame is black and white while today's is pending: the streak is
// alive, but it's lost if the day ends like this. Renders nothing without a streak.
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
      className="flex flex-none items-center gap-0.5 rounded-full bg-badge-bg px-2 py-1 font-mono text-xs leading-none font-bold text-badge-value"
    >
      <span aria-hidden="true" className={`inline-block ${playedToday ? "" : "grayscale"}`}>
        🔥
      </span>
      <span aria-hidden="true">{streak}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}
