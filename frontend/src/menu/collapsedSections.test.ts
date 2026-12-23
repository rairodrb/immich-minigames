// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"

import { isCollapsed, setCollapsed } from "./collapsedSections"

const STORAGE_KEY = "minigames-collapsed-sections"

beforeEach(() => {
  localStorage.clear()
})

describe("isCollapsed", () => {
  it("nothing is collapsed when the key is empty", () => {
    expect(isCollapsed("guessr")).toBe(false)
  })

  it("degrades to nothing-collapsed on corrupt JSON, without throwing", () => {
    localStorage.setItem(STORAGE_KEY, "{not valid json")
    expect(() => isCollapsed("guessr")).not.toThrow()
    expect(isCollapsed("guessr")).toBe(false)
  })

  it("degrades to nothing-collapsed when the stored value isn't an array", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessr: true }))
    expect(isCollapsed("guessr")).toBe(false)
  })
})

describe("setCollapsed", () => {
  it("round-trips through isCollapsed", () => {
    setCollapsed("guessr", true)
    expect(isCollapsed("guessr")).toBe(true)

    setCollapsed("guessr", false)
    expect(isCollapsed("guessr")).toBe(false)
  })

  it("collapsing one id doesn't affect another", () => {
    setCollapsed("guessr", true)
    setCollapsed("daily", true)
    setCollapsed("guessr", false)

    expect(isCollapsed("guessr")).toBe(false)
    expect(isCollapsed("daily")).toBe(true)
  })

  it("collapsing the same id twice doesn't duplicate it in storage", () => {
    setCollapsed("guessr", true)
    setCollapsed("guessr", true)

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
    expect(stored).toEqual(["guessr"])
  })
})
