import { useTranslation } from "react-i18next"

import type { ResultLevel } from "./resultLevel"

const LEVEL_CLASSES: Record<ResultLevel, { border: string; text: string }> = {
  good: { border: "border-result-good", text: "text-result-good" },
  mid: { border: "border-result-mid", text: "text-result-mid" },
  bad: { border: "border-result-bad", text: "text-result-bad" },
}

// The post-guess result card (points earned + a game-specific subtitle) shown once a round is
// revealed. Games differ in the subtitle text ("N km away", "N days off"...), where the card sits
// and how they judge the result, all passed in - the shell is shared.
interface RevealResultCardProps {
  scoreDelta: number
  // Colors the border and the points; each game decides its own level.
  level: ResultLevel
  subtitle: string
  // Positioning is game-specific (it hugs whichever picker that game uses), so callers supply the
  // fixed-position utility classes rather than baking one game's layout in here.
  positionClassName: string
  // A third, fainter line under subtitle - optional, so every existing caller (Geoguessr/
  // Dateguessr/Timeline) is unaffected. Trivium's rounds review uses it for "answered in N.Ns",
  // a detail the live-play card doesn't need (the timer bar right above it already shows that).
  detail?: string
}

export function RevealResultCard({
  scoreDelta,
  level,
  subtitle,
  positionClassName,
  detail,
}: RevealResultCardProps) {
  const { t } = useTranslation()
  return (
    <div className={`fixed z-30 ${positionClassName}`}>
      <div
        className={`rounded-2xl border-2 bg-surface px-5 py-3 text-left shadow-card ${LEVEL_CLASSES[level].border}`}
      >
        <p className={`font-mono text-lg font-bold ${LEVEL_CLASSES[level].text}`}>
          {t("common.points", { score: scoreDelta })}
        </p>
        <p className="text-sm font-semibold text-muted">{subtitle}</p>
        {detail && <p className="text-xs text-faint">{detail}</p>}
      </div>
    </div>
  )
}
