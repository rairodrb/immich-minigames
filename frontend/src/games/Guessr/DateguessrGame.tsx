import { useState } from "react"
import { useTranslation } from "react-i18next"

import { playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { DateguessrRoundOut } from "../../api/types/guessr"
import type { GameComponentProps } from "../catalog"
import { AssetCarousel } from "../shared/AssetCarousel"
import { Button } from "../shared/Button"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { RevealResultCard } from "../shared/RevealResultCard"
import { scoreLevel } from "../shared/resultLevel"
import { RoundBadge } from "../shared/RoundBadge"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useRoundGame } from "../shared/useRoundGame"
import { ABOVE_RULER_BOTTOM_CLASS, RULER_BOTTOM_CLASS, TimelineRuler } from "./TimelineRuler"
import { PinIcon } from "../shared/icons"

const GAME_TYPE = GameType.Guessr
const MODE = Mode.Dateguessr
// Fallback only - the real total (admin-configurable) comes from
// game.config.total_rounds, read off the backend's live GameOut.config.
const DEFAULT_TOTAL_ROUNDS = 5
// Same reveal-hold duration as GeoguessrGame - the ruler's own reveal animation is a bit shorter
// (TimelineRuler.tsx's REVEAL_ANIMATION_MS) but the player still needs a beat to read the
// score/days-off after it settles.
const REVEAL_HOLD_MS = 2400

// This component only ever creates/plays Dateguessr games (see GAME_TYPE/MODE above), so a
// mismatched round means the backend returned something unexpected.
function isDateguessrRound(round: RoundOut): round is DateguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Dateguessr
}

export function DateguessrGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()

  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled
  // component now (see its own docstring), so this lives here instead. Reset alongside
  // selectedDate below, same "one synchronous batch with the new round" reasoning as that.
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
  } = useRoundGame<DateguessrRoundOut, string>({
    gameType: GAME_TYPE,
    mode: MODE,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound: isDateguessrRound,
    playRound: (gameId, roundId, guess) => playRound(gameId, roundId, { date: guess }),
    onNewRound: () => {
      setSelectedDate(null)
      setAssetIndex(0)
    },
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
        description={t("dateguessr.start.description")}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !round) return null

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

      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />
      <RoundBadge
        label={t("common.roundOf", {
          current: round.round_index,
          total: game.config.total_rounds ?? DEFAULT_TOTAL_ROUNDS,
        })}
      />

      <TimelineRuler
        selected={selectedDate}
        onSelectedChange={setSelectedDate}
        actual={revealed ? round.actual_date : null}
        disabled={phase !== "guessing"}
      />

      {/* Stays mounted while the guess is submitting, so its spinner shows; gone once revealed. */}
      {phase !== "revealed" && (
        <div className={`fixed ${ABOVE_RULER_BOTTOM_CLASS} edge-left z-30`}>
          <Button
            variant="primary"
            className="px-6 py-3 shadow-card flex items-center justify-center gap-2"
            onClick={() => selectedDate && submitGuess(selectedDate)}
            disabled={selectedDate === null || busy}
            loading={phase === "submitting"}
          >
            <PinIcon />
            {t("common.confirmGuess")}
          </Button>
        </div>
      )}

      {revealed && round.days_off !== null && round.score_delta !== null && (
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
