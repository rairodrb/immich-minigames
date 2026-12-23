import { useEffect, useEffectEvent, useReducer, useRef } from "react"

import type { GameOut, PlayRoundOut, RoundOut } from "../../api/types/common"
import { prefetchInOrder } from "./imageLoading"
import { useGameSession } from "./useGameSession"

// Only the fields that stay live for the whole game. The full GameOut also carries `rounds`, but
// after the first round it would go stale (guesses update score/finished, not the round list), so
// we deliberately don't keep it - a stale `game.rounds` would be a trap for the finished screen.
interface GameState {
  id: string
  score: number
  finished: boolean
  // GameOut.config - each game reads its own keys. Captured once at game start like the fields
  // above: an admin changing a setting mid-game shouldn't retroactively change what a game already
  // in progress shows (its total, its countdown).
  config: GameOut["config"]
}

// Round-flow layer for the "fixed number of rounds, one picker per round, auto-advance after a
// reveal hold" games (Geoguessr, Dateguessr, Timeline, WhosThatPerson), built on top of
// useGameSession for the screen/busy/daily/start/resume/backToIdle
// lifecycle those games share with every other game. This hook owns what's specific to their round
// shape: round/pendingNextRound/phase state, the reveal-hold auto-advance, and submitGuess. The
// component still owns its guess input state and rendering.

export type { Screen } from "./useGameSession"
export type RoundPhase = "guessing" | "submitting" | "revealed"

interface RoundGameState<TRound> {
  game: GameState | null
  round: TRound | null
  // The round that follows the one being revealed, held back until the reveal hold elapses.
  pendingNextRound: TRound | null
  phase: RoundPhase
  // Every round already answered and moved past - not the one on screen, even while it's being
  // revealed. Rebuilt from GameOut.rounds on resume.
  answeredRounds: TRound[]
}

type RoundGameAction<TRound> =
  // A fresh or resumed game, whose last round is the pending one.
  | { type: "applied"; game: GameState; round: TRound; answeredRounds: TRound[] }
  | { type: "hydratedFinished"; game: GameState }
  | { type: "submitting" }
  | {
      type: "revealed"
      score: number
      finished: boolean
      answered: TRound
      next: TRound | null
    }
  // The reveal hold elapsed and there's a next round to move on to.
  | { type: "advanced" }

// These always move together - a new round, a reveal, an advance each rewrite several of
// them at once - so they're one reducer instead of four setters kept in step by hand.
export function roundGameReducer<TRound>(
  state: RoundGameState<TRound>,
  action: RoundGameAction<TRound>,
): RoundGameState<TRound> {
  switch (action.type) {
    case "applied":
      return {
        game: action.game,
        round: action.round,
        pendingNextRound: null,
        phase: "guessing",
        answeredRounds: action.answeredRounds,
      }
    case "hydratedFinished":
      return { ...state, game: action.game }
    case "submitting":
      return { ...state, phase: "submitting" }
    case "revealed":
      return {
        game: state.game
          ? { ...state.game, score: action.score, finished: action.finished }
          : state.game,
        round: action.answered,
        pendingNextRound: action.next,
        phase: "revealed",
        answeredRounds: state.answeredRounds,
      }
    case "advanced":
      return state.pendingNextRound
        ? {
            ...state,
            round: state.pendingNextRound,
            pendingNextRound: null,
            phase: "guessing",
            answeredRounds: state.round
              ? [...state.answeredRounds, state.round]
              : state.answeredRounds,
          }
        : state
  }
}

interface UseRoundGameConfig<TRound extends RoundOut, TGuess> {
  gameType: string
  mode: string
  revealHoldMs: number
  // Narrows a RoundOut coming off the wire to this game's own round variant. A false result means
  // the backend returned something unexpected for this component, which becomes the error screen.
  isRound: (round: RoundOut) => round is TRound
  playRound: (gameId: string, roundId: string, guess: TGuess) => Promise<PlayRoundOut>
  // Resets the component-owned guess input whenever a fresh round becomes active (game start and
  // each auto-advance).
  onNewRound: () => void
  // The fullscreen photos a round shows, the one it opens with first. The next round's are fetched
  // while the current one's result is still on screen.
  roundPhotoUrls?: (round: TRound) => string[]
  // See useGameSession's own docstring for what this changes.
  daily?: boolean
}

export function useRoundGame<TRound extends RoundOut, TGuess>({
  gameType,
  mode,
  revealHoldMs,
  isRound,
  playRound,
  onNewRound,
  roundPhotoUrls,
  daily = false,
}: UseRoundGameConfig<TRound, TGuess>) {
  const [{ game, round, pendingNextRound, phase, answeredRounds }, dispatch] = useReducer(
    roundGameReducer<TRound>,
    {
      game: null,
      round: null,
      pendingNextRound: null,
      phase: "guessing",
      answeredRounds: [],
    },
  )

  // One in-flight ref for guesses - start/resume have their own inside useGameSession, and don't
  // need to block a guess (they can't overlap in practice, but each action guards independently).
  const guessInFlightRef = useRef(false)
  // Kept in a ref so applyGame (called after an await in start/resume) always reaches the latest
  // onNewRound. Not an Effect Event: those may only be called from effects.
  const onNewRoundRef = useRef(onNewRound)
  onNewRoundRef.current = onNewRound

  // Shared by startGame (fresh GameOut from createGame) and resumeGame (an existing one from
  // getCurrentGame) - both hand off a GameOut whose last round is the current pending one (true by
  // construction for a fresh game, and true for an unfinished one per games/base.py's play_round,
  // which always appends a fresh pending round unless the game just finished).
  function applyGame(g: GameOut): boolean {
    const currentRound = g.rounds.at(-1)
    if (!currentRound || !isRound(currentRound)) return false
    dispatch({
      type: "applied",
      game: { id: g.id, score: g.score, finished: g.finished, config: g.config },
      round: currentRound,
      answeredRounds: g.rounds.slice(0, -1).filter(isRound),
    })
    onNewRoundRef.current()
    return true
  }

  function hydrateFinishedDaily(g: GameOut): boolean {
    dispatch({
      type: "hydratedFinished",
      game: { id: g.id, score: g.score, finished: true, config: g.config },
    })
    return true
  }

  const {
    screen,
    setScreen,
    busy,
    setBusy,
    hasCurrentGame,
    startGame,
    resumeGame,
    backToIdle,
    markDailyFinished,
    markRecordBeaten,
    newRecord,
    failure,
    fail,
    isCurrent,
    guarded,
  } = useGameSession({ gameType, mode, daily, applyGame, hydrateFinishedDaily })

  async function submitGuess(guess: TGuess) {
    if (!game || !round || phase !== "guessing") return
    await guarded(guessInFlightRef, async (token) => {
      setBusy(true)
      dispatch({ type: "submitting" })
      try {
        const result = await playRound(game.id, round.id, guess)
        if (!isCurrent(token)) return
        if (!isRound(result.answered_round) || (result.next_round && !isRound(result.next_round))) {
          setScreen("error")
          return
        }
        dispatch({
          type: "revealed",
          score: result.score,
          finished: result.finished,
          answered: result.answered_round,
          next: result.next_round as TRound | null,
        })
        if (result.finished) {
          markDailyFinished(game.id, result.score)
          markRecordBeaten(result.score)
        }
      } catch (err) {
        if (isCurrent(token)) fail(err)
      } finally {
        if (isCurrent(token)) setBusy(false)
      }
    })
  }

  // Once a guess is revealed, wait a beat so the player can read the result, then auto-advance to
  // the next round (or the finished screen) - no explicit "next round" click.
  // The timer's body is an effect event so it reads game/pendingNextRound as they are when it fires,
  // while the timer itself only re-arms when the phase changes - listing them as deps would restart
  // the hold whenever anything re-rendered mid-reveal, stretching it (or never letting it end).
  const onRevealHoldElapsed = useEffectEvent(() => {
    if (!game || game.finished || !pendingNextRound) {
      setScreen("finished")
      return
    }
    dispatch({ type: "advanced" })
    onNewRound()
  })
  useEffect(() => {
    if (phase !== "revealed") return
    const timer = setTimeout(() => onRevealHoldElapsed(), revealHoldMs)
    return () => clearTimeout(timer)
  }, [phase, revealHoldMs])

  // Advancing clears pendingNextRound, so the cleanup hands loading over to the round's own screen.
  const prefetchRound = useEffectEvent((next: TRound) =>
    prefetchInOrder(roundPhotoUrls?.(next) ?? []),
  )
  useEffect(() => {
    if (pendingNextRound) return prefetchRound(pendingNextRound)
  }, [pendingNextRound])

  return {
    screen,
    busy,
    game,
    round,
    answeredRounds,
    phase,
    revealed: phase === "revealed",
    hasCurrentGame,
    startGame,
    resumeGame,
    submitGuess,
    backToIdle,
    newRecord,
    failure,
  }
}
