import { describe, expect, it } from "vitest"

import { answerLevel } from "./answerLevel"

describe("answerLevel", () => {
  it("splits correct answers at half the answer window", () => {
    expect(answerLevel({ correct: true, elapsed_ms: 5000 }, 10_000)).toBe("good")
    expect(answerLevel({ correct: true, elapsed_ms: 5001 }, 10_000)).toBe("mid")
    expect(answerLevel({ correct: true, elapsed_ms: 5001 }, 20_000)).toBe("good")
  })

  it("is bad for a wrong answer however fast, and for a timeout", () => {
    expect(answerLevel({ correct: false, elapsed_ms: 100 }, 10_000)).toBe("bad")
    expect(answerLevel({ correct: false, elapsed_ms: 10_000 }, 10_000)).toBe("bad")
  })
})
