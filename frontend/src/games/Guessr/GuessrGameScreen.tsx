import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { assetThumbnailUrl, playRound } from "../../api/games"
import { GameType } from "../../api/types/common"
import type { Mode, PlayRoundIn, RoundOut } from "../../api/types/common"
import type { GuessrRoundOut } from "../../api/types/guessr"
import { AssetCarousel } from "../shared/AssetCarousel"
import { Button } from "../shared/Button"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { RevealResultCard } from "../shared/RevealResultCard"
import { scoreLevel } from "../shared/resultLevel"
import { RoundBadge } from "../shared/RoundBadge"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useRoundGame } from "../shared/useRoundGame"
import { PinIcon } from "../shared/icons"

// Fallback only - the real total (admin-configurable) comes from
// game.config.total_rounds, read off the backend's live GameOut.config.
const DEFAULT_TOTAL_ROUNDS = 5
// Longer than MoreOrLess's own REVEAL_HOLD_MS (1400ms) - there's more to take in here (the map's
// own 600ms fitBounds animation or the ruler's, plus reading both the score and how far off).
const REVEAL_HOLD_MS = 2400

interface GuessrGameScreenProps<TRound extends GuessrRoundOut> {
  mode: Mode
  daily: boolean
  title: string
  description: string
  isRound: (round: RoundOut) => round is TRound
  // What the player has marked so far, null until it's complete enough to confirm.
  guess: PlayRoundIn | null
  // Clears the mode's own picks whenever a fresh round becomes active.
  onNewRound: () => void
  resultText: (t: TFunction, round: TRound) => string
  // Where the photo area ends, for a mode whose picker takes the bottom of the screen.
  photoClassName?: string
  // Where the confirm button and the result card sit.
  controlsClassName: string
  renderPicker: (state: { round: TRound; revealed: boolean; disabled: boolean }) => ReactNode
}

// The screen every Guessr mode plays on: the photo behind, the badges, and one confirm button that
// gives way to the result. The mode owns its picker (map, ruler or both) and what's picked on it.
export function GuessrGameScreen<TRound extends GuessrRoundOut>({
  mode,
  daily,
  title,
  description,
  isRound,
  guess,
  onNewRound,
  resultText,
  photoClassName = "",
  controlsClassName,
  renderPicker,
}: GuessrGameScreenProps<TRound>) {
  const { t } = useTranslation()

  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled
  // component (see its own docstring). Reset in onNewRound, in one synchronous batch with the new
  // round, same as the mode's own picks.
  const [assetIndex, setAssetIndex] = useState(0)
  const {
    screen,
    busy,
    game,
    round,
    phase,
    revealed,
    hasCurrentGame,
    startGame,
    resumeGame,
    submitGuess,
    backToIdle,
    newRecord,
    failure,
  } = useRoundGame<TRound, PlayRoundIn>({
    gameType: GameType.Guessr,
    mode,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound,
    playRound,
    onNewRound: () => {
      onNewRound()
      setAssetIndex(0)
    },
    roundPhotoUrls: (next) => next.asset_ids.map((id) => assetThumbnailUrl(id)),
    daily,
  })

  if (screen !== "playing" || (daily && hasCurrentGame === null)) {
    return (
      <SessionScreens
        session={{
          screen,
          busy,
          hasCurrentGame,
          startGame,
          resumeGame,
          backToIdle,
          newRecord,
          failure,
        }}
        daily={daily}
        description={description}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !round) return null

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

      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />
      <RoundBadge
        label={t("common.roundOf", {
          current: round.round_index,
          total: game.config.total_rounds ?? DEFAULT_TOTAL_ROUNDS,
        })}
      />

      {renderPicker({ round, revealed, disabled: phase !== "guessing" })}

      {/* Stays mounted while the guess is submitting, so its spinner shows; gone once revealed. */}
      {phase !== "revealed" && (
        <div className={`fixed ${controlsClassName} edge-left z-30`}>
          <Button
            variant="primary"
            className="px-6 py-3 shadow-card flex items-center justify-center gap-2"
            onClick={() => guess && submitGuess(guess)}
            disabled={guess === null || busy}
            loading={phase === "submitting"}
          >
            <PinIcon />
            {t("common.confirmGuess")}
          </Button>
        </div>
      )}

      {revealed && round.score_delta !== null && (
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
