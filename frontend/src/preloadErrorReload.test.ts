import { describe, expect, it } from "vitest"

import { shouldReloadForPreloadError } from "./preloadErrorReload"

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  }
}

describe("shouldReloadForPreloadError", () => {
  it("reloads the first time", () => {
    expect(shouldReloadForPreloadError(1_000_000, memoryStorage())).toBe(true)
  })

  it("does not reload again right after a reload, so a chunk that stays missing can't loop", () => {
    const storage = memoryStorage()
    shouldReloadForPreloadError(1_000_000, storage)
    expect(shouldReloadForPreloadError(1_005_000, storage)).toBe(false)
  })

  it("reloads again once the window has passed (a later deploy)", () => {
    const storage = memoryStorage()
    shouldReloadForPreloadError(1_000_000, storage)
    expect(shouldReloadForPreloadError(1_010_000, storage)).toBe(true)
  })
})
