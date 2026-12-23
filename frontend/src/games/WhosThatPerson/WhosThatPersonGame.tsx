import { useState } from "react"
import { useTranslation } from "react-i18next"

import { assetThumbnailUrl, playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type { WhosThatPersonRoundOut } from "../../api/types/whosThatPerson"
import type { GameComponentProps } from "../catalog"
import { Button } from "../shared/Button"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { RevealResultCard } from "../shared/RevealResultCard"
import { facesLevel } from "./facesLevel"
import { RoundBadge } from "../shared/RoundBadge"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useRoundGame } from "../shared/useRoundGame"
import { DEFAULT_FACE_BOX_GROWTH } from "./faceBoxMath"
import { IncognitoPhoto } from "./IncognitoPhoto"

const GAME_TYPE = GameType.WhosThatPerson
const MODE = Mode.NamedFaces
// Fallback only - the real total (admin-configurable) comes from
// game.config.total_people, read off the backend's live GameOut.config.
const DEFAULT_TOTAL_PEOPLE = 15
// Longer than Geoguessr/Dateguessr's 2400ms - a round can reveal several faces at once, so the
// player needs more time to read all of them.
const REVEAL_HOLD_MS = 2800

// This component only ever creates/plays "whos-that-person" games, so a mismatched game_type means
// the backend returned something unexpected - same convention as every other game.
function isWhosThatPersonRound(round: RoundOut): round is WhosThatPersonRoundOut {
  return round.game_type === GameType.WhosThatPerson
}

export function WhosThatPersonGame({ daily = false }: GameComponentProps) {
  const { t } = useTranslation()

  const [guesses, setGuesses] = useState<Record<string, string>>({})
  const [activeFaceId, setActiveFaceId] = useState<string | null>(null)

  const {
    screen,
    busy,
    game,
    round,
    answeredRounds,
    phase,
    revealed,
    hasCurrentGame,
    startGame,
    resumeGame,
    submitGuess,
    backToIdle,
    newRecord,
    failure,
  } = useRoundGame<WhosThatPersonRoundOut, Record<string, string>>({
    gameType: GAME_TYPE,
    mode: MODE,
    revealHoldMs: REVEAL_HOLD_MS,
    isRound: isWhosThatPersonRound,
    playRound: (gameId, roundId, guess) => playRound(gameId, roundId, { guesses: guess }),
    onNewRound: () => {
      setGuesses({})
      setActiveFaceId(null)
    },
    roundPhotoUrls: (next) => [assetThumbnailUrl(next.asset_id)],
    daily,
  })

  function handleGuess(faceId: string, personId: string) {
    setGuesses((g) => ({ ...g, [faceId]: personId }))
  }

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
        description={t("whosThatPerson.start.description")}
        score={game?.score ?? 0}
        gameId={game?.id}
      />
    )
  }

  if (!game || !round) return null

  const allAnswered = round.faces.every((face) => guesses[face.face_id])
  // "N of 15 people asked" progress, since (unlike every other game) the round count isn't fixed -
  // a round can cover 1-5 people. Counts the round on screen too.
  const peopleAskedTotal =
    answeredRounds.reduce((sum, r) => sum + r.faces.length, 0) + round.faces.length
  const correctCount = round.faces.filter((face) => face.correct).length

  return (
    <div className="h-dvh w-full overflow-hidden bg-app-bg">
      <div className="fixed inset-0">
        <IncognitoPhoto
          key={round.id}
          assetId={round.asset_id}
          faces={round.faces}
          guesses={guesses}
          activeFaceId={activeFaceId}
          onSelectFace={setActiveFaceId}
          onGuess={handleGuess}
          phase={phase}
          growthFactor={game.config.face_box_growth ?? DEFAULT_FACE_BOX_GROWTH}
        />
      </div>

      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />
      <RoundBadge
        label={t("whosThatPerson.progress", {
          current: peopleAskedTotal,
          total: game.config.total_people ?? DEFAULT_TOTAL_PEOPLE,
        })}
      />

      {/* Stays mounted while the guess is submitting, so its spinner shows; gone once revealed. */}
      {phase !== "revealed" && (
        <div className="fixed edge-bottom edge-left z-30">
          <Button
            variant="primary"
            className="px-6 py-3 shadow-card"
            onClick={() => submitGuess(guesses)}
            disabled={!allAnswered || busy}
            loading={phase === "submitting"}
          >
            {t("whosThatPerson.submit")}
          </Button>
        </div>
      )}

      {revealed && round.score_delta !== null && (
        <RevealResultCard
          positionClassName="edge-bottom edge-left"
          scoreDelta={round.score_delta}
          level={facesLevel(correctCount, round.faces.length)}
          subtitle={t("whosThatPerson.result.correctCount", {
            correct: correctCount,
            total: round.faces.length,
          })}
        />
      )}
    </div>
  )
}
