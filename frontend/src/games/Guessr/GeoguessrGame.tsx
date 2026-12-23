import { useState } from "react"
import { useTranslation } from "react-i18next"

import { playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { GeoguessrRoundOut } from "../../api/types/guessr"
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
import { MapPicker } from "./MapPicker"
import { PinIcon } from "../shared/icons"

const GAME_TYPE = GameType.Guessr
const MODE = Mode.Geoguessr
// Fallback only - the real total (admin-configurable) comes from
// game.config.total_rounds, read off the backend's live GameOut.config.
const DEFAULT_TOTAL_ROUNDS = 5
// Longer than MoreOrLess's own REVEAL_HOLD_MS (1400ms) - there's more to take in here (the map's
// own 600ms fitBounds animation, plus reading both the score and the distance).
const REVEAL_HOLD_MS = 2400

// This component only ever creates/plays Geoguessr games (see GAME_TYPE/MODE above), so a
// mismatched round means the backend returned something unexpected.
function isGeoguessrRound(round: RoundOut): round is GeoguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Geoguessr
}

type Pin = { lat: number; lng: number }

export function GeoguessrGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()

  const [pin, setPin] = useState<Pin | null>(null)
  // Which of round.asset_ids the carousel currently shows - AssetCarousel is a controlled
  // component now (see its own docstring), so this lives here instead. Reset alongside pin below,
  // same "one synchronous batch with the new round" reasoning as pin itself.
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
  } = useRoundGame<GeoguessrRoundOut, Pin>({
    gameType: GAME_TYPE,
    mode: MODE,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound: isGeoguessrRound,
    playRound: (gameId, roundId, guess) =>
      playRound(gameId, roundId, { latitude: guess.lat, longitude: guess.lng }),
    onNewRound: () => {
      setPin(null)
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
        description={t("geoguessr.start.description")}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !round) return null

  const actual =
    revealed && round.actual_latitude !== null && round.actual_longitude !== null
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

      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />
      <RoundBadge
        label={t("common.roundOf", {
          current: round.round_index,
          total: game.config.total_rounds ?? DEFAULT_TOTAL_ROUNDS,
        })}
      />

      <MapPicker
        pin={pin}
        onPinChange={setPin}
        actual={actual}
        disabled={phase !== "guessing"}
        forceExpanded={revealed}
      />

      {/* Stays mounted while the guess is submitting, so its spinner shows; gone once revealed. */}
      {phase !== "revealed" && (
        <div className="fixed edge-bottom edge-left z-30">
          <Button
            variant="primary"
            className="px-6 py-3 shadow-card flex items-center justify-center gap-2"
            onClick={() => pin && submitGuess(pin)}
            disabled={pin === null || busy}
            loading={phase === "submitting"}
          >
            <PinIcon />
            {t("common.confirmGuess")}
          </Button>
        </div>
      )}

      {revealed && round.distance_km !== null && round.score_delta !== null && (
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
