import { QueryClient } from "@tanstack/react-query"
import type { QueryKey } from "@tanstack/react-query"

// One client for the whole tab, at module level rather than created inside a component: AuthProvider
// and useGameSession write to it from plain functions, outside any React tree.
//
// The defaults keep the "show what's cached now, always ask again" model: every mount revalidates
// (staleTime 0), nothing is ever dropped while the tab lives (gcTime Infinity - a handful of keys,
// all small), and a failure surfaces right away instead of after three silent retries, since every
// consumer already shows its own retry button.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: Infinity,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
})

export const queryKeys = {
  dailyStatus: ["daily-status"] as const,
  gameRecords: ["game-records"] as const,
  config: ["config"] as const,
  notifications: ["notifications"] as const,
  unreadNotifications: ["unread-notifications"] as const,
  adminGameSettings: ["admin", "game-settings"] as const,
  adminDailySettings: ["admin", "daily-settings"] as const,
  adminWorkers: ["admin", "workers"] as const,
  adminUsers: ["admin", "users"] as const,
  adminInvites: ["admin", "invites"] as const,
  adminReports: (entity: string, solved: boolean) => ["admin", "reports", entity, solved] as const,
}

// For when the user's own action just changed the data (finished a daily, beat a record, started a
// worker job): writes it into the cache right away instead of waiting for a round trip. A fetch for
// the same key already in flight is cancelled first - it started before the change, so its answer
// is stale and would otherwise overwrite the value written here the moment it lands. Both steps are
// synchronous (the cancel reverts the query's state on the spot), so callers can read the new value
// back immediately.
//
// A no-op when the updater has nothing to build on (returns undefined): cancelling a first-ever
// fetch with no data to fall back to would leave that query pending with nothing left to resolve it.
export function setQueryDataNow<T>(key: QueryKey, update: (prev: T | undefined) => T | undefined) {
  const next = update(queryClient.getQueryData<T>(key))
  if (next === undefined) return
  void queryClient.cancelQueries({ queryKey: key, exact: true })
  queryClient.setQueryData<T>(key, next)
}

// Everything cached belongs to whoever is logged in, so a session change drops it all: in-flight
// requests are cancelled (an answer for the previous account must not land afterwards), every query
// goes back to its empty initial state, and the ones still on screen fetch again for the new one.
export function resetAllQueries(): void {
  void queryClient.cancelQueries()
  void queryClient.resetQueries()
}
