import { describe, expect, it } from "vitest"

import type { TriviumRevealAction, TriviumRevealState } from "./triviumRevealReducer"
import { INITIAL_TRIVIUM_REVEAL, triviumRevealReducer } from "./triviumRevealReducer"

function run(actions: TriviumRevealAction[], from = INITIAL_TRIVIUM_REVEAL): TriviumRevealState {
  return actions.reduce(triviumRevealReducer, from)
}

describe("triviumRevealReducer", () => {
  it("plays revealing -> holding -> alternatives in order", () => {
    const s = run([
      { type: "wordRevealed" },
      { type: "wordRevealed" },
      { type: "questionRevealed" },
      { type: "holdElapsed" },
      { type: "alternativesShown", at: 1234 },
    ])
    expect(s).toMatchObject({
      stage: "alternatives",
      revealedWordCount: 2,
      holdElapsed: true,
      alternativesShownAt: 1234,
    })
  })

  it("doesn't show the alternatives before the hold has elapsed", () => {
    const s = run([{ type: "questionRevealed" }, { type: "alternativesShown", at: 1 }])
    expect(s.stage).toBe("holding")
    expect(s.alternativesShownAt).toBeNull()
  })

  it("ignores a late word or hold timer from an earlier stage", () => {
    const shown = run([
      { type: "questionRevealed" },
      { type: "holdElapsed" },
      { type: "alternativesShown", at: 1 },
    ])
    expect(run([{ type: "wordRevealed" }, { type: "questionRevealed" }], shown)).toBe(shown)
  })

  it("a new round resets everything at once, the pending pick and photo readiness included", () => {
    const mid = run([
      { type: "assetReadyChanged", ready: true },
      { type: "questionRevealed" },
      { type: "holdElapsed" },
      { type: "alternativesShown", at: 1 },
      { type: "picked", index: 2 },
    ])
    expect(run([{ type: "newRound" }], mid)).toEqual(INITIAL_TRIVIUM_REVEAL)
  })

  it("keeps the same state object when the photo's readiness doesn't change", () => {
    const ready = run([{ type: "assetReadyChanged", ready: true }])
    expect(triviumRevealReducer(ready, { type: "assetReadyChanged", ready: true })).toBe(ready)
  })
})
