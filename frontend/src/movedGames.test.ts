import { describe, expect, it } from "vitest"

import { movedPath } from "./movedGames"

describe("movedPath", () => {
  it.each([
    ["/geoguessr/distanceBetweenGuess", "/guessr/geoguessr"],
    ["/dateguessr/daysToDate/leaderboard", "/guessr/dateguessr/leaderboard"],
    ["/daily/geoguessr/distanceBetweenGuess", "/daily/guessr/geoguessr"],
    ["/daily/dateguessr/daysToDate/leaderboard", "/daily/guessr/dateguessr/leaderboard"],
    ["/geoguessr/distanceBetweenGuess/game/abc/rounds", "/guessr/geoguessr/game/abc/rounds"],
    ["/daily/timeline/arcade", "/daily/timeline/pictures"],
  ])("sends %s to %s", (from, to) => {
    expect(movedPath(from)).toBe(to)
  })

  it.each(["/", "/guessr/geoguessr", "/timeline/pictures", "/geoguessr/distanceBetweenGuessX"])(
    "leaves %s alone",
    (path) => {
      expect(movedPath(path)).toBeNull()
    },
  )
})
