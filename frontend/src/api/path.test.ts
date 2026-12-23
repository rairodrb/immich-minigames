import { describe, expect, it } from "vitest"

import { path } from "./path"

describe("path", () => {
  it("leaves ordinary ids as they are", () => {
    expect(path`/games/${"3f1c"}/rounds/${7}`).toBe("/games/3f1c/rounds/7")
  })

  it("keeps a value inside its own segment", () => {
    expect(path`/games/${"../admin/users"}`).toBe("/games/..%2Fadmin%2Fusers")
    expect(path`/games/${"a?b#c"}`).toBe("/games/a%3Fb%23c")
  })

  it("refuses dot segments and empty values", () => {
    expect(() => path`/games/${".."}`).toThrow()
    expect(() => path`/games/${"."}`).toThrow()
    expect(() => path`/games/${""}/rounds`).toThrow()
  })
})
