import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Mode } from "../../api/types/common"
import type { GameComponentProps } from "../catalog"
import { GuessrGameScreen } from "./GuessrGameScreen"
import { actualPin, isFullguessrRound, placeAndDateResult } from "./guessrRounds"
import { MapPicker } from "./MapPicker"
import {
  ABOVE_RULER_BOTTOM_CLASS,
  ABOVE_RULER_BUTTONS_BOTTOM_CLASS,
  ABOVE_RULER_BUTTONS_HEIGHT_CLASS,
  RULER_BOTTOM_CLASS,
  TimelineRuler,
} from "./TimelineRuler"

type Pin = { lat: number; lng: number }

// Both pickers on one screen: the ruler along the bottom and the map right above its zoom buttons.
// The one confirm button waits for both, in whichever order they're marked.
export function FullguessrGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()
  const [pin, setPin] = useState<Pin | null>(null)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  return (
    <GuessrGameScreen
      mode={Mode.Fullguessr}
      daily={daily}
      title={t("guessr.modes.fullguessr")}
      description={t("fullguessr.start.description")}
      isRound={isFullguessrRound}
      guess={
        pin && selectedDate !== null
          ? { latitude: pin.lat, longitude: pin.lng, date: selectedDate }
          : null
      }
      onNewRound={() => {
        setPin(null)
        setSelectedDate(null)
      }}
      resultText={placeAndDateResult}
      photoClassName={RULER_BOTTOM_CLASS}
      controlsClassName={ABOVE_RULER_BOTTOM_CLASS}
      renderPicker={({ round, revealed, disabled }) => (
        <>
          <MapPicker
            pin={pin}
            onPinChange={setPin}
            actual={revealed ? actualPin(round) : null}
            disabled={disabled}
            forceExpanded={revealed}
            positionClassName={ABOVE_RULER_BUTTONS_BOTTOM_CLASS}
            expandedHeightClassName={ABOVE_RULER_BUTTONS_HEIGHT_CLASS}
          />
          <TimelineRuler
            selected={selectedDate}
            onSelectedChange={setSelectedDate}
            actual={revealed ? round.actual_date : null}
            disabled={disabled}
          />
        </>
      )}
    />
  )
}
