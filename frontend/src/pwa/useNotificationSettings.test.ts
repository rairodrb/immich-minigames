// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { NotificationPreferences } from "../api/types/notifications"

// Only the typed request functions and the browser-API wrappers are mocked - the hook's own state
// handling is what's under test.
vi.mock("../api/config", () => ({ getConfig: vi.fn() }))
vi.mock("../api/notifications", () => ({
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
  setNotificationLanguage: vi.fn(),
  subscribeToPush: vi.fn(),
  sendTestNotification: vi.fn(),
}))
vi.mock("./push", () => ({
  getPushSupport: () => "ready",
  requestNotificationPermission: vi.fn(),
  subscribePush: vi.fn(),
}))
vi.mock("./unsubscribeDevice", () => ({ unsubscribeDeviceEverywhere: vi.fn() }))
vi.mock("../i18n", () => ({ default: { language: "en" } }))

const { getConfig } = await import("../api/config")
const { getNotificationPreferences, updateNotificationPreferences } =
  await import("../api/notifications")
const { unsubscribeDeviceEverywhere } = await import("./unsubscribeDevice")
const { useNotificationSettings } = await import("./useNotificationSettings")

const PREFERENCES: NotificationPreferences = {
  daily_reminders: false,
  birthdays: false,
  album_anniversary: false,
  language: "en",
}

// What navigator.serviceWorker reports as this browser's current push subscription.
let browserSubscription: object | null = null

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.mocked(getConfig).mockResolvedValue({ push_public_key: "key" } as Awaited<
    ReturnType<typeof getConfig>
  >)
  vi.mocked(getNotificationPreferences).mockResolvedValue(PREFERENCES)
  browserSubscription = { endpoint: "https://push.example/1" }
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: async () => ({
        pushManager: { getSubscription: async () => browserSubscription },
      }),
    },
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

async function renderLoaded() {
  const hook = renderHook(() => useNotificationSettings())
  await waitFor(() => expect(hook.result.current.preferences).toEqual(PREFERENCES))
  await waitFor(() => expect(hook.result.current.subscribed).toBe(true))
  return hook
}

describe("saving a preference", () => {
  it("blocks a second toggle while the first one is still saving", async () => {
    const save = deferred<NotificationPreferences>()
    vi.mocked(updateNotificationPreferences).mockReturnValue(save.promise)
    const { result } = await renderLoaded()

    act(() => {
      void result.current.setToggle("birthdays", true)
    })
    expect(result.current.savingPreferences).toBe(true)
    await act(() => result.current.setToggle("daily_reminders", true))

    expect(updateNotificationPreferences).toHaveBeenCalledTimes(1)
    await act(async () => {
      save.resolve({ ...PREFERENCES, birthdays: true })
      await save.promise
    })
    expect(result.current.savingPreferences).toBe(false)
  })

  it("rolls back and says so when the save fails", async () => {
    vi.mocked(updateNotificationPreferences).mockRejectedValue(new Error("offline"))
    const { result } = await renderLoaded()

    await act(() => result.current.setToggle("birthdays", true))

    expect(result.current.preferences?.birthdays).toBe(false)
    expect(result.current.preferencesSaveError).toBe(true)
    expect(result.current.savingPreferences).toBe(false)
  })
})

describe("loading the preferences", () => {
  it("reports a failed load and recovers on reload", async () => {
    vi.mocked(getNotificationPreferences)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(PREFERENCES)
    const { result } = renderHook(() => useNotificationSettings())
    await waitFor(() => expect(result.current.preferencesLoadError).toBe(true))
    expect(result.current.preferences).toBeNull()

    act(() => result.current.reloadPreferences())

    await waitFor(() => expect(result.current.preferences).toEqual(PREFERENCES))
    expect(result.current.preferencesLoadError).toBe(false)
  })
})

describe("deactivate", () => {
  it("turns the switch off when unsubscribing worked", async () => {
    vi.mocked(unsubscribeDeviceEverywhere).mockImplementation(async () => {
      browserSubscription = null
      return true
    })
    const { result } = await renderLoaded()

    await act(() => result.current.deactivate())

    expect(result.current.subscribed).toBe(false)
    expect(result.current.deactivationError).toBe(false)
  })

  it("keeps the switch on and reports it when the browser is still subscribed", async () => {
    vi.mocked(unsubscribeDeviceEverywhere).mockResolvedValue(false)
    const { result } = await renderLoaded()

    await act(() => result.current.deactivate())

    expect(result.current.subscribed).toBe(true)
    expect(result.current.deactivationError).toBe(true)
  })
})
