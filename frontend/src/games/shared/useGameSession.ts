import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState } from "react"

import { createDailyGame, getDailyStatus } from "../../api/daily"
import { apiErrorStatus, failureKind } from "../../api/errors"
import type { FailureKind } from "../../api/errors"
import { createGame, getCurrentGame, getGame } from "../../api/games"
import { queryClient, queryKeys, setQueryDataNow } from "../../api/queryClient"
import type { GameOut } from "../../api/types/common"
import type { DailyStatusOut } from "../../api/types/daily"
import type { GameRecordsOut } from "../../api/types/records"
import { useDailyFinishedNotifier } from "./dailyFinishedContext"
import { useGuardedRequests } from "./useGuardedRequests"

export type Screen = "idle" | "playing" | "finished" | "error"

// A failure needs no handling of its own (the idle screen keeps the last cached status), but the
// rejection still has to be caught or it surfaces as an unhandled promise rejection.
function revalidateDailyStatus() {
  queryClient.invalidateQueries({ queryKey: queryKeys.dailyStatus }).catch(() => {})
}

interface SessionState {
  screen: Screen
  // Only meaningful while screen is "idle" - every read site (the blank-guard + IdleScreen prop,
  // duplicated identically in all six games) already only cares about it in that state. Writing it
  // is now something this reducer refuses outright while any other screen is active, instead of
  // trusting each of this file's three writers (the two idle-check effects, the daily 409
  // fallback) to keep re-deriving the same guard individually.
  hasCurrentGame: boolean | null
}

type SessionAction =
  // hasCurrentGame is optional and applied atomically with the screen change itself, in the same
  // dispatch - two separate dispatches (setScreen(...) then setHasCurrentGame(...)) would process
  // in order against the already-updated state, so the second one would find screen no longer
  // "idle" and get silently dropped by the case below, even though both calls happened in the same
  // tick.
  | { type: "screen"; screen: Screen; hasCurrentGame?: boolean | null }
  | { type: "hasCurrentGame"; value: boolean | null }

// Exported for its own unit tests: it holds the invariant this whole reducer was introduced for
// (a "hasCurrentGame" write is refused unless the screen is idle), and as a pure function that
// invariant can be pinned without mounting the hook or mocking the API layer.
export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "screen":
      return {
        screen: action.screen,
        hasCurrentGame:
          action.hasCurrentGame !== undefined ? action.hasCurrentGame : state.hasCurrentGame,
      }
    case "hasCurrentGame":
      return state.screen === "idle" ? { ...state, hasCurrentGame: action.value } : state
  }
}

// Game-lifecycle layer extracted out of useRoundGame/MoreOrLessGame/ImmichdleGame
// All three had copied this same block character-for-character since useRoundGame
// only covered games whose round flow fit its own reveal-hold shape, and MoreOrLess/Immichdle's
// don't. This hook owns only screen/busy/daily/start/resume/backToIdle/the idle-screen "has an
// active game" check/the daily 409 fallback - every game uses it. useRoundGame is now built on top
// of this for the games whose round flow *does* fit its reveal-hold shape.
interface UseGameSessionConfig {
  gameType: string
  mode: string
  // Maps a freshly-created or resumed GameOut onto this game's own state; returns whether it
  // succeeded (false -> error screen, same as a network failure). A resumed game carries its
  // answered rounds before the pending one, so the same mapping covers both.
  applyGame: (g: GameOut) => boolean
  // Maps an already-finished daily GameOut (found by the idle-screen status check) onto this
  // game's own "finished" state; returns whether it succeeded (false -> error screen). Only ever
  // called when `daily` is true.
  hydrateFinishedDaily: (g: GameOut) => boolean
  // True when this instance is playing today's daily challenge (menu/
  // DailyGameRoute.tsx) instead of a normal game. Changes which endpoint creates a game, where the
  // idle-screen "has an active game" check reads from (GET /daily's status instead of
  // get_current_game, which excludes daily games by design), and that an already-finished daily
  // jumps straight to the finished screen instead of ever offering "Jugar" again.
  daily?: boolean
}

export function useGameSession({
  gameType,
  mode,
  applyGame,
  hydrateFinishedDaily,
  daily = false,
}: UseGameSessionConfig) {
  // Whether the current player has an unfinished game for this (gameType, mode); null
  // while the idle-screen check below is still in flight, during which IdleScreen keeps its play
  // buttons disabled (a fast tap on "Start" would otherwise abandon the game it hasn't found yet).
  const [state, dispatch] = useReducer(sessionReducer, { screen: "idle", hasCurrentGame: null })
  const { screen, hasCurrentGame } = state
  // Stable across renders (dispatch itself is): callers list setScreen in effect deps, and a fresh
  // function per render would re-arm their timers on every unrelated re-render.
  const setScreen = useCallback((next: Screen, nextHasCurrentGame?: boolean | null) => {
    dispatch({ type: "screen", screen: next, hasCurrentGame: nextHasCurrentGame })
  }, [])
  const setHasCurrentGame = useCallback((value: boolean | null) => {
    dispatch({ type: "hasCurrentGame", value })
  }, [])
  const [busy, setBusy] = useState(false)
  // Whether the game that just finished beat this mode's previous personal best - shown on the
  // finished screen. Reset whenever a game starts or resumes.
  const [newRecord, setNewRecord] = useState(false)
  // What sent the session to the error screen, for its message - null for a failure that wasn't a
  // request (an unexpected response shape).
  const [failure, setFailure] = useState<FailureKind | null>(null)
  // The daily game's id, known from GET /daily's status before the player has done
  // anything - resumeGame() reads this instead of calling getCurrentGame (which never returns a
  // daily game).
  const dailyGameIdRef = useRef<string | null>(null)
  // Set by markDailyFinished (the player's own guess ended today's daily), consumed by the effect
  // below once the finished screen is actually on screen.
  const justFinishedDailyRef = useRef(false)
  const notifyDailyFinished = useDailyFinishedNotifier()

  const { isCurrent, guarded, discardInFlight } = useGuardedRequests()
  const startInFlightRef = useRef(false)

  // An Effect Event so the idle effect below can call the latest hydrateFinishedDaily without
  // listing it as a dependency (which would re-run the effect - and the fetch it triggers - every
  // render). applyGame doesn't need the same treatment: it's only ever called from
  // startGame/resumeGame, plain functions re-created fresh every render, not from inside an effect.
  const hydrateFinishedDailyEvent = useEffectEvent(hydrateFinishedDaily)

  // menu/DailySection.tsx reads/revalidates the same "daily-status" key, so finishing a daily here
  // and going back to the menu (or viceversa) shows the fresh state without a round trip's worth of flash.
  // A non-daily instance never fetches it at all.
  const dailyStatusQuery = useQuery({
    queryKey: queryKeys.dailyStatus,
    queryFn: getDailyStatus,
    enabled: daily,
  })

  // Derived from the query instead of chained off the fetch promise directly, since its data can
  // change for reasons other than this effect re-running (another mounted consumer's revalidation,
  // or this hook's own markDailyFinished() below) - the `screen !== "idle"` guard is what keeps
  // those from interfering with an active/just-finished game.
  //
  // The effect depends on these plain values, not on the state object: its identity changes on
  // mount (the cached copy) and again when the revalidation lands, even when this mode's status and
  // game didn't change at all - and each re-run would cancel the in-flight getGame and start
  // another one.
  const dailyValue = dailyStatusQuery.data
  const dailyFailed = dailyStatusQuery.isError && dailyValue === undefined
  const dailyLoaded = dailyValue !== undefined
  const dailyModeStatus = dailyValue?.modes.find((m) => m.game_type === gameType && m.mode === mode)
  const dailyModeStatusValue = dailyModeStatus?.status
  const dailyModeGameId = dailyModeStatus?.game_id ?? null

  useEffect(() => {
    if (screen !== "idle" || !daily) return

    if (dailyFailed) {
      setHasCurrentGame(false)
      return
    }
    if (!dailyLoaded) return

    dailyGameIdRef.current = dailyModeGameId

    if (dailyModeStatusValue === "finished" && dailyModeGameId) {
      // hasCurrentGame stays null (not false) until this resolves - SessionScreens' loading state
      // for `daily && hasCurrentGame === null` is what's on screen right now, and setting it false
      // early would release that guard while screen is still
      // "idle", showing a stutter of the idle/play screen before the fetch below flips to
      // "finished". Setting it together with the screen transition (both branches below) means the
      // guard only lifts once there's something real to show.
      let cancelled = false
      getGame(dailyModeGameId)
        .then((g) => {
          if (cancelled) return
          setScreen(hydrateFinishedDailyEvent(g) ? "finished" : "error", false)
        })
        .catch((err: unknown) => {
          if (cancelled) return
          setFailure(failureKind(err))
          setScreen("error", false)
        })
      return () => {
        cancelled = true
      }
    }
    setHasCurrentGame(dailyModeStatusValue === "in_progress")
  }, [
    screen,
    daily,
    dailyFailed,
    dailyLoaded,
    dailyModeStatusValue,
    dailyModeGameId,
    setScreen,
    setHasCurrentGame,
  ])

  // Non-daily "has an active game" check - unaffected by the cache migration above.
  useEffect(() => {
    if (screen !== "idle" || daily) return
    let cancelled = false
    getCurrentGame(gameType, mode)
      .then((g) => {
        if (!cancelled) setHasCurrentGame(g !== null)
      })
      .catch(() => {
        if (!cancelled) setHasCurrentGame(false)
      })
    return () => {
      cancelled = true
    }
  }, [screen, gameType, mode, daily, setHasCurrentGame])

  // Fires on the transition to the finished screen, not inside markDailyFinished itself:
  // useRoundGame calls that one during the "revealed" phase, a whole revealHoldMs before the
  // finished screen exists, and the follow-up modal is timed off that screen appearing.
  // hydrateFinishedDaily's path (re-opening an already-played daily) never sets the ref, so
  // revisiting a finished daily notifies nobody.
  useEffect(() => {
    if (screen !== "finished" || !justFinishedDailyRef.current) return
    justFinishedDailyRef.current = false
    notifyDailyFinished?.()
  }, [screen, notifyDailyFinished])

  // A request failed: the error screen, saying why.
  function fail(err: unknown) {
    setFailure(failureKind(err))
    setScreen("error")
  }

  async function startGame() {
    setNewRecord(false)
    setFailure(null)
    await guarded(startInFlightRef, async (token) => {
      setBusy(true)
      try {
        const g = daily ? await createDailyGame(gameType, mode) : await createGame(gameType, mode)
        if (!isCurrent(token)) return
        setScreen(applyGame(g) ? "playing" : "error")
      } catch (err) {
        if (!isCurrent(token)) return
        if (daily && apiErrorStatus(err) === 409) {
          // Today's attempt was consumed between the idle status check and this create (another
          // tab/device) - re-run the status check instead of showing a generic error; it lands on
          // the finished (or in-progress) state instead, the "already played today" behavior.
          // Fetched directly rather than through the query on purpose: this must always be a real,
          // fresh request, never joined onto one already in flight. The cache is written *before* moving to idle so the idle effect derives
          // from the fresh status rather than flashing the stale "not played" one, and the screen
          // change carries hasCurrentGame itself (a bare hasCurrentGame write is refused outside
          // idle). On failure it settles on false rather than staying blank.
          try {
            const status = await getDailyStatus()
            if (!isCurrent(token)) return
            setQueryDataNow<DailyStatusOut>(queryKeys.dailyStatus, () => status)
            setScreen("idle", null)
          } catch {
            if (isCurrent(token)) setScreen("idle", false)
          }
          return
        }
        fail(err)
      } finally {
        if (isCurrent(token)) setBusy(false)
      }
    })
  }

  // "Continuar" button's action: picks the player's existing unfinished game back up
  // instead of creating a new one.
  async function resumeGame() {
    setNewRecord(false)
    setFailure(null)
    await guarded(startInFlightRef, async (token) => {
      setBusy(true)
      try {
        const g = daily
          ? dailyGameIdRef.current
            ? await getGame(dailyGameIdRef.current)
            : null
          : await getCurrentGame(gameType, mode)
        if (!isCurrent(token)) return
        if (!g) {
          // Finished or abandoned elsewhere (another tab/device) since the idle check found it -
          // drop "Continue" instead of leaving a button that does nothing.
          setHasCurrentGame(false)
          if (daily) revalidateDailyStatus()
          return
        }
        if (daily && g.finished) {
          // Today's daily was finished in another tab: show it as finished directly, the same
          // screen the idle check would have landed on had it known.
          setScreen(hydrateFinishedDaily(g) ? "finished" : "error", false)
          revalidateDailyStatus()
          return
        }
        setScreen(applyGame(g) ? "playing" : "error")
      } catch (err) {
        if (isCurrent(token)) fail(err)
      } finally {
        if (isCurrent(token)) setBusy(false)
      }
    })
  }

  function backToIdle() {
    discardInFlight() // discard any in-flight guess/start response that arrives later
    // Back to "unknown" so the idle check runs again with the play buttons disabled, instead of
    // offering whatever it found last time (e.g. "Start" for a game that's now in progress).
    setScreen("idle", null)
    setFailure(null)
    // The idle effect above only re-derives from the daily-status query, it doesn't itself fetch -
    // without this explicit revalidation, returning to idle would keep showing whatever
    // "daily-status" last resolved to instead of re-checking (e.g. after a finished/in-progress
    // game was abandoned).
    if (daily) revalidateDailyStatus()
  }

  // For when the player's own action just finished today's daily (the round hook/game component
  // already has the final GameOut's id and score in hand) - pushes it into the "daily-status" cache
  // immediately instead of waiting for the next revalidation's round trip. `gameId` is needed
  // because the cached entry for this mode was last written while still "not_played" (game_id
  // null) - without passing it here, DailySection's "share all" would drop this mode until the next
  // real revalidation fills game_id back in. No-op for non-daily games.
  function markDailyFinished(gameId: string, score: number) {
    if (!daily) return
    // Marked before the cache guard below: even with nothing cached to update, the game really did
    // just end, and the follow-up modal (menu/DailyGameRoute.tsx) fetches the day's status itself.
    justFinishedDailyRef.current = true
    // Nothing to read-modify-write if this mode's status was never fetched yet (shouldn't happen in
    // practice: reaching a playable daily round means the idle screen's own query already
    // populated this key) - skip rather than fabricate a DailyStatusOut for the other modes we don't
    // know about; the next real revalidation (e.g. backToIdle's) fills it in correctly.
    setQueryDataNow<DailyStatusOut>(queryKeys.dailyStatus, (base) => {
      if (!base) return undefined
      return {
        ...base,
        // The day's first finished daily is the one that extends the streak.
        streak: base.modes.some((m) => m.status === "finished") ? base.streak : base.streak + 1,
        modes: base.modes.map((m) =>
          m.game_type === gameType && m.mode === mode
            ? { ...m, status: "finished", game_id: gameId, score }
            : m,
        ),
      }
    })
  }

  // For when the player's own action just finished a *non-daily* game with a new personal best -
  // pushes it into the "game-records" cache immediately instead of
  // waiting for the next time the main menu mounts and revalidates. Daily games never touch this
  // key: ScoresService.get_personal_records excludes them (a daily score isn't comparable to
  // normal play), same reason markDailyFinished above is a no-op for non-daily games.
  function markRecordBeaten(score: number) {
    if (daily) return
    const prev = queryClient.getQueryData<GameRecordsOut>(queryKeys.gameRecords)
    // Nothing to read-modify-write if the main menu's own query never populated this key in
    // this tab session yet - skip rather than fabricate a records list missing every other mode;
    // the next real mount of the menu fills it in correctly (with this score already included,
    // since it's already persisted server-side by the time this runs).
    if (!prev) return
    const existing = prev.records.find((r) => r.game_type === gameType && r.mode === mode)
    if (existing && existing.best_score >= score) return
    // A first-ever score isn't "beating" anything - only a previous best counts.
    if (existing) setNewRecord(true)
    setQueryDataNow<GameRecordsOut>(queryKeys.gameRecords, (p) => {
      const base = p ?? prev
      return {
        records: existing
          ? base.records.map((r) =>
              r.game_type === gameType && r.mode === mode ? { ...r, best_score: score } : r,
            )
          : [...base.records, { game_type: gameType, mode, best_score: score }],
      }
    })
  }

  return {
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
  }
}
