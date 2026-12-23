// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"

import { shareNatively } from "./nativeShare"

function stubDevice({ coarse, share }: { coarse: boolean; share?: () => Promise<void> }) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: coarse && query.includes("coarse") }))
  Object.assign(navigator, { share, canShare: share ? () => true : undefined })
}

afterEach(() => {
  vi.unstubAllGlobals()
  Object.assign(navigator, { share: undefined, canShare: undefined })
})

describe("shareNatively", () => {
  it("leaves it to the caller where there's no share sheet, or on a desktop", async () => {
    stubDevice({ coarse: true })
    expect(await shareNatively("hi")).toBe(false)
    const share = vi.fn(() => Promise.resolve())
    stubDevice({ coarse: false, share })
    expect(await shareNatively("hi")).toBe(false)
    expect(share).not.toHaveBeenCalled()
  })

  it("counts a share, or the sheet being closed, as handled", async () => {
    stubDevice({ coarse: true, share: () => Promise.resolve() })
    expect(await shareNatively("hi")).toBe(true)
    stubDevice({ coarse: true, share: () => Promise.reject(new DOMException("x", "AbortError")) })
    expect(await shareNatively("hi")).toBe(true)
  })

  it("falls back when the browser refuses", async () => {
    stubDevice({
      coarse: true,
      share: () => Promise.reject(new DOMException("x", "NotAllowedError")),
    })
    expect(await shareNatively("hi")).toBe(false)
  })
})
