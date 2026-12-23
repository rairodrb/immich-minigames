import { useTranslation } from "react-i18next"

import type { RoundsComponentProps } from "../catalog"
import { GuessrRoundsScreen } from "./GuessrRoundsScreen"
import { dateResult, isDateguessrRound } from "./guessrRounds"
import { ABOVE_RULER_BOTTOM_CLASS, RULER_BOTTOM_CLASS, TimelineRuler } from "./TimelineRuler"

// Read-only review: every picker here is `disabled`, so its change callback is never invoked.
function noop() {}

export function DateguessrRounds(props: RoundsComponentProps) {
  const { t } = useTranslation()
  return (
    <GuessrRoundsScreen
      {...props}
      title={t("guessr.modes.dateguessr")}
      isRound={isDateguessrRound}
      resultText={dateResult}
      photoClassName={RULER_BOTTOM_CLASS}
      controlsClassName={ABOVE_RULER_BOTTOM_CLASS}
      renderPicker={(round) => (
        <TimelineRuler
          key={round.id}
          selected={round.guess_date}
          onSelectedChange={noop}
          actual={round.actual_date}
          disabled
          showZoomControls={false}
        />
      )}
    />
  )
}
