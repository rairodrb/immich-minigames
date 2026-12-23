import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Mode } from "../../api/types/common"
import type { GameComponentProps } from "../catalog"
import { GuessrGameScreen } from "./GuessrGameScreen"
import { dateResult, isDateguessrRound } from "./guessrRounds"
import { ABOVE_RULER_BOTTOM_CLASS, RULER_BOTTOM_CLASS, TimelineRuler } from "./TimelineRuler"

export function DateguessrGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  return (
    <GuessrGameScreen
      mode={Mode.Dateguessr}
      daily={daily}
      title={t("guessr.modes.dateguessr")}
      description={t("dateguessr.start.description")}
      isRound={isDateguessrRound}
      guess={selectedDate === null ? null : { date: selectedDate }}
      onNewRound={() => setSelectedDate(null)}
      resultText={dateResult}
      photoClassName={RULER_BOTTOM_CLASS}
      controlsClassName={ABOVE_RULER_BOTTOM_CLASS}
      renderPicker={({ round, revealed, disabled }) => (
        <TimelineRuler
          selected={selectedDate}
          onSelectedChange={setSelectedDate}
          actual={revealed ? round.actual_date : null}
          disabled={disabled}
        />
      )}
    />
  )
}
