import { describe, expect, it } from "vitest"

import type { DailyStatusOut } from "../api/types/daily"
import { defaultLeaderboardHref, navSectionFor } from "./navItems"

describe("navSectionFor", () => {
  it.each([
    ["/", "games"],
    ["/geoguessr/distance/leaderboard", "leaderboard"],
    ["/daily/trivium/mixed/leaderboard", "leaderboard"],
    ["/notifications", "notifications"],
    ["/profile", "profile"],
    ["/profile/edit", "profile"],
    ["/settings", "profile"],
    ["/admin/reports", "profile"],
  ])("%s belongs to %s", (path, section) => {
    expect(navSectionFor(path)).toBe(section)
  })
})

describe("defaultLeaderboardHref", () => {
  const status = (modes: { game_type: string; mode: string }[]) =>
    ({ modes }) as unknown as DailyStatusOut

  it("opens the first daily in rotation", () => {
    const href = defaultLeaderboardHref(status([{ game_type: "trivium", mode: "mixed" }]))
    expect(href).toBe("/daily/trivium/mixed/leaderboard")
  })

  it("falls back to a normal board with no dailies, or before the status is known", () => {
    for (const value of [undefined, status([])]) {
      const href = defaultLeaderboardHref(value)
      expect(href).toMatch(/^\/[^/]+\/[^/]+\/leaderboard$/)
      expect(href).not.toMatch(/^\/daily\//)
    }
  })
})
