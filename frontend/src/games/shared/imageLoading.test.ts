// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"

import { prefetchInOrder, useImageLoad } from "./imageLoading"
import {
  IMAGE_TIMEOUT_MS,
  MAX_IMAGE_ATTEMPTS,
  initialRetryState,
  retryDelayMs,
  retryReducer,
} from "./retryBudget"
import type { RetryState } from "./retryBudget"

const loading = (attempt: number, generation: number, retryScheduled = false): RetryState => ({
  status: "loading",
  attempt,
  generation,
  retryScheduled,
})

// One failed attempt followed by the end of its backoff - what an automatic retry amounts to.
function failAndRetry(state: RetryState): RetryState {
  return retryReducer(retryReducer(state, { type: "attemptFailed" }), { type: "retryNow" })
}

describe("retryReducer", () => {
  it("leaves a fresh first attempt untouched on reset or srcChanged", () => {
    // The mount-time srcChanged lands here, and must not bump `generation` - that would remount
    // the very element whose request has just started.
    expect(retryReducer(initialRetryState, { type: "reset" })).toBe(initialRetryState)
    expect(retryReducer(initialRetryState, { type: "srcChanged" })).toBe(initialRetryState)
  })

  it("starts a new src over with a full budget but without asking for another element", () => {
    // The new src already changes imgKey; a generation bump on top would mount a second element.
    const loaded: RetryState = { ...loading(1, 3), status: "loaded" }
    expect(retryReducer(loaded, { type: "srcChanged" })).toEqual(loading(0, 3))
    const failed: RetryState = { ...loading(2, 4), status: "failed" }
    expect(retryReducer(failed, { type: "srcChanged" })).toEqual(loading(0, 4))
    expect(retryReducer(loading(1, 2, true), { type: "srcChanged" })).toEqual(loading(0, 2))
  })

  it("spends one attempt per failure, but asks for a new element only once the backoff is over", () => {
    const afterFirst = retryReducer(initialRetryState, { type: "attemptFailed" })
    expect(afterFirst).toEqual(loading(1, 0, true))

    const retried = retryReducer(afterFirst, { type: "retryNow" })
    expect(retried).toEqual(loading(1, 1))
    expect(failAndRetry(retried)).toEqual(loading(2, 2))
  })

  it("counts a failure only once while its retry is waiting", () => {
    // onError and the per-attempt timeout can both report the same dead element.
    const waiting = retryReducer(initialRetryState, { type: "attemptFailed" })

    expect(retryReducer(waiting, { type: "attemptFailed" })).toBe(waiting)
  })

  it("ignores retryNow when no retry is scheduled", () => {
    expect(retryReducer(initialRetryState, { type: "retryNow" })).toBe(initialRetryState)
  })

  it("gives up only once the whole budget is spent", () => {
    let state = initialRetryState
    for (let i = 0; i < MAX_IMAGE_ATTEMPTS - 1; i++) {
      state = failAndRetry(state)
      expect(state.status).toBe("loading")
    }

    expect(retryReducer(state, { type: "attemptFailed" }).status).toBe("failed")
  })

  it("ignores a failure once the photo has painted", () => {
    // A timer armed for an attempt can fire just after its own onLoad landed; honouring it would
    // pull a photo that's already on screen back off it.
    const loaded = retryReducer(initialRetryState, { type: "loaded" })

    expect(retryReducer(loaded, { type: "attemptFailed" })).toBe(loaded)
  })

  it("hands a manual retry a generation nobody has seen, even though the budget resets to 0", () => {
    let state = initialRetryState
    for (let i = 0; i < MAX_IMAGE_ATTEMPTS; i++) {
      state = failAndRetry(state)
    }
    expect(state.status).toBe("failed")

    const retried = retryReducer(state, { type: "reset" })

    expect(retried.attempt).toBe(0)
    expect(retried.status).toBe("loading")
    // The whole point: a key the <img> hasn't been mounted under before.
    expect(retried.generation).toBeGreaterThan(state.generation)
  })
})

describe("useImageLoad", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // The hook only ever reads `complete`/`naturalWidth` off the element, so a stand-in is enough -
  // jsdom never actually loads an image.
  function attachImage(
    result: { current: ReturnType<typeof useImageLoad> },
    { painted }: { painted: boolean },
  ) {
    result.current.imgRef.current = {
      complete: painted,
      naturalWidth: painted ? 800 : 0,
    } as HTMLImageElement
  }

  // Runs out the current attempt's timer and then the backoff before the next one.
  function timeOutAttempt(failedSoFar: number) {
    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS)
    })
    if (failedSoFar + 1 < MAX_IMAGE_ATTEMPTS) {
      act(() => {
        vi.advanceTimersByTime(retryDelayMs(failedSoFar + 1))
      })
    }
  }

  it("remounts the element when an attempt runs out of time, after the backoff", () => {
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    const firstKey = result.current.imgKey
    attachImage(result, { painted: false })

    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS)
    })
    expect(result.current.imgKey).toBe(firstKey)

    act(() => {
      vi.advanceTimersByTime(retryDelayMs(1))
    })
    expect(result.current.status).toBe("loading")
    expect(result.current.imgKey).not.toBe(firstKey)
  })

  it("never retries an errored element on the spot", () => {
    // A 429 from the thumbnail rate limit fires onError immediately; an instant retry would spend
    // the whole budget in milliseconds.
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    const firstKey = result.current.imgKey
    attachImage(result, { painted: false })

    act(() => {
      result.current.onError()
    })
    act(() => {
      vi.advanceTimersByTime(retryDelayMs(1) - 1)
    })
    expect(result.current.imgKey).toBe(firstKey)

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current.imgKey).not.toBe(firstKey)

    act(() => {
      result.current.onError()
    })
    act(() => {
      vi.advanceTimersByTime(retryDelayMs(2) - 1)
    })
    expect(result.current.status).toBe("loading")
    const secondKey = result.current.imgKey
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current.imgKey).not.toBe(secondKey)
  })

  it("recovers a photo that already painted, without asking for a new element", () => {
    // The missed-`load` case: the pixels are there, only the state saying so was lost.
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    const firstKey = result.current.imgKey
    attachImage(result, { painted: true })

    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS)
    })

    expect(result.current.status).toBe("loaded")
    expect(result.current.imgKey).toBe(firstKey)
  })

  it("fails only after the whole budget of attempts has timed out", () => {
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    attachImage(result, { painted: false })

    for (let i = 0; i < MAX_IMAGE_ATTEMPTS - 1; i++) {
      timeOutAttempt(i)
      expect(result.current.status).toBe("loading")
    }
    timeOutAttempt(MAX_IMAGE_ATTEMPTS - 1)

    expect(result.current.status).toBe("failed")
  })

  it("stops arming timers once the photo is loaded", () => {
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    act(() => {
      result.current.onLoad()
    })

    act(() => {
      vi.advanceTimersByTime(IMAGE_TIMEOUT_MS * MAX_IMAGE_ATTEMPTS * 2)
    })

    expect(result.current.status).toBe("loaded")
  })

  it("treats a new src as already loaded when the element is showing it", () => {
    // A cached photo can fire `load` before this hook's own reset runs; resetting blindly is what
    // used to strand it behind a permanent spinner.
    const { result, rerender } = renderHook(({ src }) => useImageLoad(src), {
      initialProps: { src: "/one.jpg" },
    })
    act(() => {
      result.current.onLoad()
    })
    attachImage(result, { painted: true })

    rerender({ src: "/two.jpg" })

    expect(result.current.status).toBe("loaded")
  })

  it("starts over for a new src the element has not painted", () => {
    const { result, rerender } = renderHook(({ src }) => useImageLoad(src), {
      initialProps: { src: "/one.jpg" },
    })
    act(() => {
      result.current.onLoad()
    })
    attachImage(result, { painted: false })

    const generationBefore = result.current.imgKey.split("#")[1]

    rerender({ src: "/two.jpg" })

    expect(result.current.status).toBe("loading")
    // Exactly one element for the new photo: the src change alone moves the key.
    expect(result.current.imgKey).toBe(`/two.jpg#${generationBefore}`)
  })

  it("retry() puts a failed photo back to loading on a brand-new element", () => {
    const { result } = renderHook(() => useImageLoad("/photo.jpg"))
    attachImage(result, { painted: false })
    for (let i = 0; i < MAX_IMAGE_ATTEMPTS; i++) {
      timeOutAttempt(i)
    }
    expect(result.current.status).toBe("failed")
    const failedKey = result.current.imgKey

    act(() => {
      result.current.retry()
    })

    expect(result.current.status).toBe("loading")
    expect(result.current.imgKey).not.toBe(failedKey)
  })
})

describe("prefetchInOrder", () => {
  let images: { src: string; onload?: () => void; onerror?: () => void }[]

  beforeEach(() => {
    images = []
    vi.stubGlobal(
      "Image",
      class {
        src = ""
        constructor() {
          images.push(this)
        }
      },
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const requested = () => images.map((img) => img.src)

  it.each(["onload", "onerror"] as const)("holds the rest until the first one's %s", (event) => {
    prefetchInOrder(["a", "b", "c"])
    expect(requested()).toEqual(["a"])

    images[0]![event]!()
    expect(requested()).toEqual(["a", "b", "c"])
  })

  it("requests nothing more once called off", () => {
    const cancel = prefetchInOrder(["a", "b"])
    cancel()
    images[0]!.onload!()
    expect(requested()).toEqual(["a"])
  })

  it("does nothing without photos", () => {
    prefetchInOrder([])
    expect(requested()).toEqual([])
  })
})
