import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { GeoguessrRoundOut } from "../../api/types/guessr"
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
import { MapPicker } from "./MapPicker"

function isGeoguessrRound(round: RoundOut): round is GeoguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Geoguessr
}

// MapPicker's onPinChange is a required prop even in read-only review - every round here is
// `disabled`, so it's never actually invoked.
function noop() {}

// Steps through an already-finished Geoguessr game's rounds, one at a time, exactly as they looked
// right after their reveal - mirrors GeoguessrGame.tsx's own
// finished-round layout, but with the stepper's prev/next arrows in place of a live game.
export function GeoguessrRounds({ game, onBack }: RoundsComponentProps) {
  const { t } = useTranslation()

  // actual_latitude never got set on a round still pending an answer (a game reached mid-play by
  // URL) - same convention MoreOrLessRounds.tsx already established for its own redacted-field
  // check: there's nothing to reveal for it.
  const stepper = useRoundStepper(game, isGeoguessrRound, (r) => r.actual_latitude !== null)

  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled component
  // (see its own docstring). useRoundStepper's prev/next don't go through a synchronous "new round"
  // callback the way useRoundGame's onNewRound does (GeoguessrGame.tsx's own reset), so this resets
  // via an effect on the round's id instead (a key={round.id} remount wouldn't reach it: the state
  // lives here, not in AssetCarousel). Declared before the `!stepper` early return below (hooks
  // can't follow it) - `stepper?.round.id` is undefined until a round exists, which is harmless as a
  // dependency.
  const [assetIndex, setAssetIndex] = useState(0)
  useEffect(() => setAssetIndex(0), [stepper?.round.id])

  if (!stepper) return null
  const { round, index, total, prev, next } = stepper
  const currentAssetId = round.asset_ids[assetIndex]

  const pin =
    round.guess_latitude !== null && round.guess_longitude !== null
      ? { lat: round.guess_latitude, lng: round.guess_longitude }
      : null
  const actual =
    round.actual_latitude !== null && round.actual_longitude !== null
      ? { lat: round.actual_latitude, lng: round.actual_longitude }
      : null

  return (
    <div className="h-dvh w-full overflow-hidden bg-app-bg">
      <div className="fixed inset-0">
        <AssetCarousel
          key={round.id}
          assetIds={round.asset_ids}
          alt={t("guessr.modes.geoguessr")}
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

      {/* No forceExpanded - collapsed-by-default, hover(desktop)/tap(mobile)-to-expand, exactly
          like real gameplay's own reveal state. Forcing it open always would permanently cover the
          asset carousel underneath, with no way to browse the round's other photos. key={round.id}
          remounts the map fresh on every stepper navigation, so its own fitBounds reveal animation
          replays instead of tweening between two unrelated rounds' coordinates. */}
      <MapPicker key={round.id} pin={pin} onPinChange={noop} actual={actual} disabled />

      {round.distance_km !== null && round.score_delta !== null && (
        <RevealResultCard
          positionClassName="edge-bottom edge-left"
          scoreDelta={round.score_delta}
          level={scoreLevel(round.score_delta, game.config.max_score)}
          subtitle={t("geoguessr.result.distance", { distance: round.distance_km })}
        />
      )}
    </div>
  )
}
