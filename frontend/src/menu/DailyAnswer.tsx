import { useTranslation } from "react-i18next"

import { albumThumbnailUrl, personThumbnailUrl } from "../api/games"
import type { DailyAnswerOut } from "../api/types/leaderboard"
import { PersonAvatar } from "../games/shared/PersonAvatar"

// Who (or which album) everyone had to guess that day, above the ranking.
export function DailyAnswer({ answer }: { answer: DailyAnswerOut }) {
  const { t } = useTranslation()
  const isPerson = answer.kind === "person"
  return (
    <div className="mb-3 flex items-center gap-4 border-b border-line px-3 pb-3">
      <PersonAvatar
        src={isPerson ? personThumbnailUrl(answer.id) : albumThumbnailUrl(answer.id, "thumbnail")}
        alt=""
        size="md"
      />
      <div className="min-w-0">
        <p className="text-sm text-muted">
          {t(isPerson ? "daily.leaderboard.answerPerson" : "daily.leaderboard.answerAlbum")}
        </p>
        <p className="text-lg leading-snug font-bold break-words text-primary">{answer.name}</p>
      </div>
    </div>
  )
}
