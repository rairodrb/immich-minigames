import type { DailyStatusOut } from "../api/types/daily"
import { GAME_CATALOG } from "../games/catalog"
import { DAILY_CATEGORY, leaderboardHref } from "./leaderboardNav"

export type NavSection = "games" | "leaderboard" | "notifications" | "profile"

// Which entry of the main navigation a path belongs to. Settings and the admin panel count as
// Profile, since that's where they're reached from.
export function navSectionFor(pathname: string): NavSection {
  if (pathname.endsWith("/leaderboard")) return "leaderboard"
  if (pathname === "/notifications") return "notifications"
  if (/^\/(profile|settings|admin)(\/|$)/.test(pathname)) return "profile"
  return "games"
}

// Where "Leaderboard" lands, since every board belongs to a mode: the first daily in rotation, or
// the first game's when there's none (or it isn't known yet). The page itself walks to the others.
export function defaultLeaderboardHref(status: DailyStatusOut | undefined): string {
  const daily = status?.modes[0]
  if (daily) return leaderboardHref(DAILY_CATEGORY, { gameType: daily.game_type, mode: daily.mode })
  const game = GAME_CATALOG[0]!
  return leaderboardHref(game.gameType, { gameType: game.gameType, mode: game.modes[0]!.mode })
}
