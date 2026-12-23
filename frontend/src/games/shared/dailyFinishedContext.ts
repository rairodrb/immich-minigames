import { createContext, useContext } from "react"

// "The player just finished today's daily" signal, from useGameSession (which is the only place
// that knows a daily ended by an actual guess, and not by re-opening an already-played one) up to
// menu/DailyGameRoute.tsx (which opens the follow-up modal).
//
// A context rather than a callback threaded through every *Game.tsx and its session hook: the
// signal starts deep inside useGameSession and only the daily route listens for it.
//
// Null outside /daily/... (no provider) - every normal game calls the notifier and nothing happens.
export const DailyFinishedContext = createContext<(() => void) | null>(null)

export function useDailyFinishedNotifier(): (() => void) | null {
  return useContext(DailyFinishedContext)
}
