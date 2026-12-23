import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

import type { RoundOut } from "../../api/types/common"
import type { GuessrRoundOut } from "../../api/types/guessr"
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

interface GuessrRoundsScreenProps<TRound extends GuessrRoundOut> extends RoundsComponentProps {
  title: string
  isRound: (round: RoundOut) => round is TRound
  resultText: (t: TFunction, round: TRound) => string
  // See GuessrGameScreen's props of the same name.
  photoClassName?: string
  controlsClassName: string
  // The mode's read-only picker(s). Key them by round.id: a fresh mount on every stepper move
  // replays their reveal animation instead of tweening between two unrelated rounds' answers.
  renderPicker: (round: TRound) => ReactNode
}

// Steps through an already-finished game's rounds, one at a time, exactly as they looked right
// after their reveal - mirrors GuessrGameScreen's own finished-round layout, but with the stepper's
// prev/next arrows in place of a live game.
export function GuessrRoundsScreen<TRound extends GuessrRoundOut>({
  game,
  onBack,
  title,
  isRound,
  resultText,
  photoClassName = "",
  controlsClassName,
  renderPicker,
}: GuessrRoundsScreenProps<TRound>) {
  const { t } = useTranslation()

  // A round still pending an answer (a game reached mid-play by URL) has no score and its answer
  // redacted: there's nothing to reveal for it.
  const stepper = useRoundStepper(game, isRound, (r) => r.score_delta !== null)

  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled component
  // (see its own docstring). useRoundStepper's prev/next don't go through a synchronous "new round"
  // callback the way useRoundGame's onNewRound does, so this resets via an effect on the round's id
  // instead (a key={round.id} remount wouldn't reach it: the state lives here, not in
  // AssetCarousel). Declared before the `!stepper` early return below (hooks can't follow it) -
  // `stepper?.round.id` is undefined until a round exists, which is harmless as a dependency.
  const [assetIndex, setAssetIndex] = useState(0)
  useEffect(() => setAssetIndex(0), [stepper?.round.id])

  if (!stepper) return null
  const { round, index, total, prev, next } = stepper
  const currentAssetId = round.asset_ids[assetIndex]

  return (
    <div className="h-dvh w-full overflow-hidden bg-app-bg">
      <div className={`fixed inset-0 overflow-hidden ${photoClassName}`}>
        <AssetCarousel
          key={round.id}
          assetIds={round.asset_ids}
          alt={title}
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

      {renderPicker(round)}

      {round.score_delta !== null && (
        <RevealResultCard
          positionClassName={`${controlsClassName} edge-left`}
          scoreDelta={round.score_delta}
          level={scoreLevel(round.score_delta, game.config.max_score)}
          subtitle={resultText(t, round)}
        />
      )}
    </div>
  )
}
