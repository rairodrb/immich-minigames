import { describe, expect, it } from "vitest"

import { INITIAL_TIMELINE_FLY, timelineFlyReducer } from "./timelineFlyReducer"

describe("timelineFlyReducer", () => {
  it("finishing the fly moves focus once, even if both finish paths fire", () => {
    let s = timelineFlyReducer(INITIAL_TIMELINE_FLY, {
      type: "flyMeasured",
      transform: { dx: 10, dy: 20, scale: 0.2 },
    })
    s = timelineFlyReducer(s, { type: "flyStarted" })
    s = timelineFlyReducer(s, { type: "flyFinished", focus: { kind: "card", index: 2 } })
    expect(s).toMatchObject({
      revealDone: true,
      focusTarget: { kind: "card", index: 2 },
      focusToken: 1,
    })
    expect(timelineFlyReducer(s, { type: "flyFinished", focus: { kind: "card", index: 2 } })).toBe(
      s,
    )
  })

  it("a new round resets the fly without animating back, keeping the focus counter", () => {
    const finished = timelineFlyReducer(
      timelineFlyReducer(INITIAL_TIMELINE_FLY, { type: "flyStarted" }),
      { type: "flyFinished", focus: { kind: "gap", index: 1 } },
    )
    const next = timelineFlyReducer(finished, { type: "newRound" })
    expect(next).toMatchObject({
      flyTransform: null,
      flyReady: false,
      revealDone: false,
      focusTarget: null,
      transitionEnabled: false,
      focusToken: 1,
    })
    expect(timelineFlyReducer(next, { type: "transitionReenabled" }).transitionEnabled).toBe(true)
  })
})
