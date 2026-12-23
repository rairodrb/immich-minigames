import { describe, expect, it } from "vitest"

import { scoreLevel } from "./resultLevel"

describe("scoreLevel", () => {
  it("cuts at exactly 80% and 40% of the maximum", () => {
    expect([5000, 4000, 3999, 2000, 1999, 0].map((s) => scoreLevel(s))).toEqual([
      "good",
      "good",
      "mid",
      "mid",
      "bad",
      "bad",
    ])
  })

  it("is relative to the game's own maximum", () => {
    expect(scoreLevel(900, 1000)).toBe("good")
    expect(scoreLevel(900, 5000)).toBe("bad")
  })
})
