import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { DateguessrRoundOut } from "../../api/types/guessr"
import type { RoundsComponentProps } from "../catalog"
import { AssetCarousel } from "../shared/AssetCarousel"
import { BackButton } from "../shared/BackButton"
import { EntryOptionsMenu } from "../shared/EntryOptionsMenu"
import { ImmichLink } from "../shared/ImmichLink"
import { ReportMenuItem } from "../shared/ReportMenuItem"
import { RevealResultCard } from "../shared/RevealResultCard"
import { scoreLevel } from "../shared/resultLevel"
import { RoundStepper } from "../rounds/RoundStepper"
import { useRoundStepper } from "../shared/useRoundStepper"
import { ABOVE_RULER_BOTTOM_CLASS, RULER_BOTTOM_CLASS, TimelineRuler } from "./TimelineRuler"

function isDateguessrRound(round: RoundOut): round is DateguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Dateguessr
}

// TimelineRuler's onSelectedChange is a required prop even in read-only review - every round here
// is `disabled`, so it's never actually invoked.
function noop() {}

// Steps through an already-finished Dateguessr game's rounds, one at a time, exactly as they
// looked right after their reveal - mirrors DateguessrGame.tsx's own
// finished-round layout, but with the stepper's prev/next arrows in place of a live game.
export function DateguessrRounds({ game, onBack }: RoundsComponentProps) {
  const { t } = useTranslation()

  // actual_date never got set on a round still pending an answer (a game reached mid-play by URL)
  // - same convention MoreOrLessRounds.tsx already established for its own redacted-field check:
  // there's nothing to reveal for it.
  const stepper = useRoundStepper(game, isDateguessrRound, (r) => r.actual_date !== null)

  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled component
  // (see its own docstring). useRoundStepper's prev/next don't go through a synchronous "new round"
  // callback the way useRoundGame's onNewRound does (DateguessrGame.tsx's own reset), so this resets
  // via an effect on the round's id instead (a key={round.id} remount wouldn't reach it: the state
  // lives here, not in AssetCarousel). Declared before the `!stepper` early return below (hooks
  // can't follow it) - `stepper?.round.id` is undefined until a round exists, which is harmless as a
  // dependency.
  const [assetIndex, setAssetIndex] = useState(0)
  useEffect(() => setAssetIndex(0), [stepper?.round.id])

  if (!stepper) return null
  const { round, index, total, prev, next } = stepper
  const currentAssetId = round.asset_ids[assetIndex]

  return (
    <div className="h-dvh w-full overflow-hidden bg-app-bg">
      <div className={`fixed inset-0 ${RULER_BOTTOM_CLASS} overflow-hidden`}>
        <AssetCarousel
          key={round.id}
          assetIds={round.asset_ids}
          alt={t("guessr.modes.dateguessr")}
          index={assetIndex}
          onIndexChange={setAssetIndex}
        />
      </div>

      <BackButton label={t("common.back")} onClick={() => onBack?.()} />
      <RoundStepper current={index + 1} total={total} onPrev={prev} onNext={next} />

      <div className="fixed edge-top edge-right z-30">
        {currentAssetId && (
          <EntryOptionsMenu>
            <ImmichLink kind="asset" id={currentAssetId} />
            <ReportMenuItem kind="asset" id={currentAssetId} />
          </EntryOptionsMenu>
        )}
      </div>

      {/* key={round.id} remounts the ruler fresh on every stepper navigation, so its own pan/zoom
          reveal animation replays instead of tweening between two unrelated rounds' dates (same
          reasoning as GeoguessrRounds.tsx's MapPicker). */}
      <TimelineRuler
        key={round.id}
        selected={round.guess_date}
        onSelectedChange={noop}
        actual={round.actual_date}
        disabled
        showZoomControls={false}
      />

      {round.days_off !== null && round.score_delta !== null && (
        <RevealResultCard
          positionClassName={`${ABOVE_RULER_BOTTOM_CLASS} edge-left`}
          scoreDelta={round.score_delta}
          level={scoreLevel(round.score_delta, game.config.max_score)}
          subtitle={t("dateguessr.result.daysOff", { count: round.days_off })}
        />
      )}
    </div>
  )
}
