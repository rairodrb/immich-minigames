// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

// The module reads the stored choice and the OS setting as it loads, so each case loads its own.
async function load({
  systemReduces = false,
  stored,
}: {
  systemReduces?: boolean
  stored?: string
}) {
  vi.resetModules()
  localStorage.clear()
  document.documentElement.className = ""
  if (stored) localStorage.setItem("minigames-motion", stored)
  const query = { matches: systemReduces, addEventListener: vi.fn() }
  vi.stubGlobal("matchMedia", () => query)
  const motion = await import("./motion")
  motion.initMotion()
  return { motion, query }
}

const hasClass = () => document.documentElement.classList.contains("reduce-motion")

describe("motion preference", () => {
  beforeEach(() => vi.unstubAllGlobals())

  it("follows the system by default, including when it changes", async () => {
    const { motion, query } = await load({ systemReduces: true })
    expect(motion.getMotionPreference()).toBe("system")
    expect(hasClass()).toBe(true)

    query.matches = false
    query.addEventListener.mock.calls[0]![1]()
    expect(hasClass()).toBe(false)
    expect(motion.prefersReducedMotion()).toBe(false)
  })

  it("lets the player's choice win over the system, both ways", async () => {
    const full = await load({ systemReduces: true, stored: "full" })
    expect(full.motion.prefersReducedMotion()).toBe(false)
    expect(hasClass()).toBe(false)

    const reduce = await load({ systemReduces: false, stored: "reduce" })
    expect(reduce.motion.prefersReducedMotion()).toBe(true)
    expect(hasClass()).toBe(true)
  })

  it("applies and remembers a change right away", async () => {
    const { motion } = await load({})
    motion.setMotionPreference("reduce")
    expect(hasClass()).toBe(true)
    expect(localStorage.getItem("minigames-motion")).toBe("reduce")

    motion.setMotionPreference("system")
    expect(hasClass()).toBe(false)
    expect(localStorage.getItem("minigames-motion")).toBeNull()
  })
})
