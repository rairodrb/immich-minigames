import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Mode } from "../../api/types/common"
import type { GameComponentProps } from "../catalog"
import { GuessrGameScreen } from "./GuessrGameScreen"
import { actualPin, isGeoguessrRound, placeResult } from "./guessrRounds"
import { MapPicker } from "./MapPicker"

type Pin = { lat: number; lng: number }

export function GeoguessrGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()
  const [pin, setPin] = useState<Pin | null>(null)

  return (
    <GuessrGameScreen
      mode={Mode.Geoguessr}
      daily={daily}
      title={t("guessr.modes.geoguessr")}
      description={t("geoguessr.start.description")}
      isRound={isGeoguessrRound}
      guess={pin && { latitude: pin.lat, longitude: pin.lng }}
      onNewRound={() => setPin(null)}
      resultText={placeResult}
      controlsClassName="edge-bottom"
      renderPicker={({ round, revealed, disabled }) => (
        <MapPicker
          pin={pin}
          onPinChange={setPin}
          actual={revealed ? actualPin(round) : null}
          disabled={disabled}
          forceExpanded={revealed}
        />
      )}
    />
  )
}
