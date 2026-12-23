import { useTranslation } from "react-i18next"

import type { RoundsComponentProps } from "../catalog"
import { GuessrRoundsScreen } from "./GuessrRoundsScreen"
import { actualPin, guessPin, isGeoguessrRound, placeResult } from "./guessrRounds"
import { MapPicker } from "./MapPicker"

// Read-only review: every picker here is `disabled`, so its change callback is never invoked.
function noop() {}

export function GeoguessrRounds(props: RoundsComponentProps) {
  const { t } = useTranslation()
  return (
    <GuessrRoundsScreen
      {...props}
      title={t("guessr.modes.geoguessr")}
      isRound={isGeoguessrRound}
      resultText={placeResult}
      controlsClassName="edge-bottom"
      renderPicker={(round) => (
        // No forceExpanded - collapsed-by-default, hover(desktop)/tap(mobile)-to-expand. Forcing it
        // open always would permanently cover the photos underneath, with no way to browse them.
        <MapPicker
          key={round.id}
          pin={guessPin(round)}
          onPinChange={noop}
          actual={actualPin(round)}
          disabled
        />
      )}
    />
  )
}
