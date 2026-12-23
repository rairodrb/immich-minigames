// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SKIP_WAITING_MESSAGE } from "./messages"

// register.ts keeps its state (the registration, whether this tab asked for the update) at module
// level, so every test imports a fresh copy of it against a fresh fake service worker container.

interface FakeWorker {
  postMessage: ReturnType<typeof vi.fn>
}

class FakeContainer extends EventTarget {
  controller: object | null
  registration: { waiting: FakeWorker | null; update: ReturnType<typeof vi.fn> }
  register: ReturnType<typeof vi.fn>

  constructor({ controlled, waiting }: { controlled: boolean; waiting: FakeWorker | null }) {
    super()
    this.controller = controlled ? {} : null
    this.registration = { waiting, update: vi.fn(() => Promise.resolve()) }
    this.register = vi.fn(() => Promise.resolve(this.registration))
  }

  changeController() {
    this.controller = {}
    this.dispatchEvent(new Event("controllerchange"))
  }
}

function fakeWorker(): FakeWorker {
  return { postMessage: vi.fn() }
}

let reload: ReturnType<typeof vi.fn>
// Each fresh copy of the module adds its own window/document listeners; left in place, an earlier
// test's copy would react to a later test's events.
let added: Array<[EventTarget, string, EventListenerOrEventListenerObject | null]> = []

beforeEach(() => {
  vi.resetModules()
  reload = vi.fn()
  vi.stubGlobal("location", { ...window.location, reload })
  for (const target of [window, document]) {
    const original = target.addEventListener.bind(target)
    vi.spyOn(target, "addEventListener").mockImplementation((type, listener, options) => {
      added.push([target, type, listener])
      original(type, listener, options)
    })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  for (const [target, type, listener] of added) target.removeEventListener(type, listener)
  added = []
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, "serviceWorker")
})

async function setup(options: { controlled: boolean; waiting: FakeWorker | null }) {
  const container = new FakeContainer(options)
  Object.defineProperty(navigator, "serviceWorker", { value: container, configurable: true })
  const mod = await import("./register")
  mod.registerServiceWorker()
  window.dispatchEvent(new Event("load"))
  // Let register()'s promise chain settle.
  await vi.waitFor(() => expect(container.register).toHaveBeenCalled())
  await Promise.resolve()
  return { container, ...mod }
}

describe("registerServiceWorker", () => {
  it("does nothing where service workers aren't available", async () => {
    const mod = await import("./register")
    expect(() => mod.registerServiceWorker()).not.toThrow()
    expect(() => mod.applyPendingUpdate()).not.toThrow()
  })

  it("doesn't reload on the very first install, now or at the next safe moment", async () => {
    const { container, applyPendingUpdate } = await setup({ controlled: false, waiting: null })
    container.changeController()
    applyPendingUpdate()
    expect(reload).not.toHaveBeenCalled()
  })

  it("activates a worker that was already waiting at page load", async () => {
    const waiting = fakeWorker()
    const { container } = await setup({ controlled: true, waiting })

    expect(waiting.postMessage).toHaveBeenCalledWith({ type: SKIP_WAITING_MESSAGE })
    container.changeController()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("asks a waiting worker to activate only once", async () => {
    const waiting = fakeWorker()
    const { applyPendingUpdate } = await setup({ controlled: true, waiting })

    applyPendingUpdate()
    applyPendingUpdate()
    expect(waiting.postMessage).toHaveBeenCalledTimes(1)
  })

  it("is a no-op with no update waiting", async () => {
    const { container, applyPendingUpdate } = await setup({ controlled: true, waiting: null })

    applyPendingUpdate()
    expect(reload).not.toHaveBeenCalled()
    // Nothing was requested, so a controller change can only come from another tab.
    container.changeController()
    expect(reload).not.toHaveBeenCalled()
  })

  it("defers the reload to the next safe moment when another tab activated the update", async () => {
    const { container, applyPendingUpdate } = await setup({ controlled: true, waiting: null })

    container.changeController()
    expect(reload).not.toHaveBeenCalled()

    applyPendingUpdate()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("applies the update when the tab goes to the background", async () => {
    const { container } = await setup({ controlled: true, waiting: null })
    const waiting = fakeWorker()
    container.registration.waiting = waiting

    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true })
    document.dispatchEvent(new Event("visibilitychange"))
    Reflect.deleteProperty(document, "visibilityState")

    expect(waiting.postMessage).toHaveBeenCalledWith({ type: SKIP_WAITING_MESSAGE })
  })
})
