import { describe, expect, it } from "vitest"

import type { MoreOrLessRoundOut } from "../../api/types/moreOrLess"
import type { MoreOrLessRoundState } from "./moreOrLessRoundReducer"
import { INITIAL_MORE_OR_LESS_ROUND, moreOrLessRoundReducer } from "./moreOrLessRoundReducer"

const nextRound = {
  id: "r2",
  candidate_id: "p3",
  candidate_name: "Ceci",
} as MoreOrLessRoundOut

const playing: MoreOrLessRoundState = moreOrLessRoundReducer(INITIAL_MORE_OR_LESS_ROUND, {
  type: "roundApplied",
  reference: { id: "p1", name: "Ana", value: 10 },
  candidate: { id: "p2", name: "Bea", roundId: "r1" },
})

describe("moreOrLessRoundReducer", () => {
  it("a count guess counts up first, then reveals once the count-up is done", () => {
    let s = moreOrLessRoundReducer(playing, {
      type: "guessSubmitted",
      guess: "more",
      counting: true,
    })
    expect(s).toMatchObject({ candidatePhase: "counting", pendingGuess: "more" })
    s = moreOrLessRoundReducer(s, {
      type: "guessResolved",
      correct: true,
      nextRound,
      value: { kind: "count", value: 42 },
    })
    expect(s).toMatchObject({ candidatePhase: "counting", countTarget: 42 })
    s = moreOrLessRoundReducer(s, { type: "countDone" })
    expect(s.candidatePhase).toBe("revealed")
  })

  it("a date guess jumps straight to revealed", () => {
    let s = moreOrLessRoundReducer(playing, {
      type: "guessSubmitted",
      guess: "less",
      counting: false,
    })
    expect(s.candidatePhase).toBe("guessing")
    s = moreOrLessRoundReducer(s, {
      type: "guessResolved",
      correct: false,
      nextRound: null,
      value: { kind: "date", value: "1990-01-01" },
    })
    expect(s).toMatchObject({ candidatePhase: "revealed", revealValue: "1990-01-01" })
  })

  it("finishing the slide promotes the candidate to reference, once", () => {
    let s = moreOrLessRoundReducer(playing, {
      type: "guessResolved",
      correct: true,
      nextRound,
      value: { kind: "count", value: 42 },
    })
    s = moreOrLessRoundReducer(s, { type: "slideStarted", offset: { x: -100, y: 0 } })
    const finished = moreOrLessRoundReducer(s, { type: "slideFinished" })
    expect(finished).toMatchObject({
      reference: { id: "p2", name: "Bea", value: 42 },
      candidate: { id: "p3", name: "Ceci", roundId: "r2" },
      candidatePhase: "guessing",
      countTarget: null,
      revealResult: null,
      sliding: false,
      transitionEnabled: false,
    })
    // transitionend and the fallback timer can both finish it.
    expect(moreOrLessRoundReducer(finished, { type: "slideFinished" })).toBe(finished)
  })
})
