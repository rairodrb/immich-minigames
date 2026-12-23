import { describe, expect, it } from "vitest"

import type { RoundOut } from "../../api/types/common"
import { fixedLengthResult } from "./correctCount"

const rounds = [{ correct: true }, { correct: false }, { correct: true }] as RoundOut[]

describe("fixedLengthResult", () => {
  it("counts correct answers over every question of a fixed-length game", () => {
    expect(fixedLengthResult({ config: { max_rounds: 3 }, rounds })).toEqual({
      correct: 2,
      total: 3,
    })
  })

  it("is null for a game played until the first mistake", () => {
    expect(fixedLengthResult({ config: { max_rounds: 0 }, rounds })).toBeNull()
    expect(fixedLengthResult({ config: {}, rounds })).toBeNull()
  })
})
