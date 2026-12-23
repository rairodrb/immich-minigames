import { Fragment } from "react"
import { useTranslation } from "react-i18next"

import type { RoundsComponentProps } from "../catalog"
import { GuessrRoundsScreen } from "./GuessrRoundsScreen"
import { actualPin, guessPin, isFullguessrRound, placeAndDateResult } from "./guessrRounds"
import { MapPicker } from "./MapPicker"
import {
  ABOVE_RULER_BOTTOM_CLASS,
  ABOVE_RULER_BUTTONS_HEIGHT_CLASS,
  RULER_BOTTOM_CLASS,
  TimelineRuler,
} from "./TimelineRuler"

// Read-only review: every picker here is `disabled`, so its change callback is never invoked.
function noop() {}

export function FullguessrRounds(props: RoundsComponentProps) {
  const { t } = useTranslation()
  return (
    <GuessrRoundsScreen
      {...props}
      title={t("guessr.modes.fullguessr")}
      isRound={isFullguessrRound}
      resultText={placeAndDateResult}
      photoClassName={RULER_BOTTOM_CLASS}
      controlsClassName={ABOVE_RULER_BOTTOM_CLASS}
      renderPicker={(round) => (
        <Fragment key={round.id}>
          {/* Right above the ruler: its zoom buttons aren't shown in a review. Not forceExpanded -
              see GeoguessrRounds.tsx. */}
          <MapPicker
            pin={guessPin(round)}
            onPinChange={noop}
            actual={actualPin(round)}
            disabled
            positionClassName={ABOVE_RULER_BOTTOM_CLASS}
            expandedHeightClassName={ABOVE_RULER_BUTTONS_HEIGHT_CLASS}
          />
          <TimelineRuler
            selected={round.guess_date}
            onSelectedChange={noop}
            actual={round.actual_date}
            disabled
            showZoomControls={false}
          />
        </Fragment>
      )}
    />
  )
}
