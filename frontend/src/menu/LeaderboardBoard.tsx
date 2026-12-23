import { useTranslation } from "react-i18next"

import { personThumbnailUrl } from "../api/games"
import type { LeaderboardEntryOut } from "../api/types/leaderboard"
import { useAuth } from "../auth/useAuth"
import { PersonAvatar } from "../games/shared/PersonAvatar"

// `streak` only exists on daily boards, and is null on any day but today (a streak is "consecutive
// days up to now", so next to a past date it would read as that date's).
export type BoardEntry = LeaderboardEntryOut & { streak?: number | null }

function StreakBadge({ streak }: { streak: number }) {
  const { t } = useTranslation()
  const label = t("daily.leaderboard.streak", { count: streak })
  return (
    <span
      title={label}
      className="flex-none rounded-full bg-badge-bg px-2 py-1.5 font-mono text-xs leading-none font-bold text-badge-value"
    >
      <span aria-hidden="true">🔥{streak}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

function Row({ entry }: { entry: BoardEntry }) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const name = entry.username ?? t("common.deletedAccount")
  const isMe = user !== null && entry.username === user.username

  return (
    <li className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${isMe ? "bg-primary/10" : ""}`}>
      <span className="w-6 flex-none text-center font-bold text-muted">{entry.rank}</span>
      <PersonAvatar
        src={entry.skin_person_id ? personThumbnailUrl(entry.skin_person_id) : null}
        alt=""
      />
      <span title={name} className="min-w-0 flex-1 truncate font-semibold text-ink">
        {name}
      </span>
      {isMe && (
        <span className="flex-none rounded-full bg-primary px-2 py-1 text-xs leading-none font-bold text-on-primary">
          {t("leaderboard.you")}
        </span>
      )}
      {typeof entry.streak === "number" && <StreakBadge streak={entry.streak} />}
      <span className="flex-none text-right font-mono font-bold text-ink">
        {new Intl.NumberFormat(i18n.language).format(entry.best_score)}
      </span>
    </li>
  )
}

export function LeaderboardBoard({ entries }: { entries: BoardEntry[] }) {
  const { t } = useTranslation()
  if (entries.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">{t("leaderboard.empty")}</p>
  }
  return (
    <ol className="flex flex-col gap-1">
      {entries.map((entry) => (
        <Row key={entry.rank} entry={entry} />
      ))}
    </ol>
  )
}
