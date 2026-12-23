// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../api/notifications", () => ({ unsubscribeFromPush: vi.fn() }))

const { unsubscribeFromPush } = await import("../api/notifications")
const { unsubscribeDeviceEverywhere } = await import("./unsubscribeDevice")

function stubSubscription(subscription: object | null) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => ({
        pushManager: { getSubscription: async () => subscription },
      }),
    },
  })
}

afterEach(() => {
  vi.clearAllMocks()
})

describe("unsubscribeDeviceEverywhere", () => {
  it("reports success when both sides unsubscribe", async () => {
    stubSubscription({ endpoint: "https://push.example/1", unsubscribe: async () => true })
    vi.mocked(unsubscribeFromPush).mockResolvedValue()

    await expect(unsubscribeDeviceEverywhere()).resolves.toBe(true)
    expect(unsubscribeFromPush).toHaveBeenCalledWith("https://push.example/1")
  })

  it("reports success when there was nothing to unsubscribe", async () => {
    stubSubscription(null)

    await expect(unsubscribeDeviceEverywhere()).resolves.toBe(true)
    expect(unsubscribeFromPush).not.toHaveBeenCalled()
  })

  it("reports failure instead of throwing when the backend call fails", async () => {
    stubSubscription({ endpoint: "https://push.example/1", unsubscribe: async () => true })
    vi.mocked(unsubscribeFromPush).mockRejectedValue(new Error("offline"))

    await expect(unsubscribeDeviceEverywhere()).resolves.toBe(false)
  })
})
