// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, render, screen } from "@testing-library/react"

import { DailyCountdown } from "./DailyCountdown"

const NOW = new Date("2026-08-13T10:00:00Z").getTime()
const MINUTE = 60_000

describe("DailyCountdown", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("subtracts how long ago the status arrived, not just the server's offset", () => {
    // A status fetched 20 minutes ago (served from cache now) said 1 hour was left - so 40 minutes
    // are left now, not a fresh hour.
    render(
      <DailyCountdown
        resetsAt="2026-08-13T11:00:00Z"
        serverNow="2026-08-13T10:00:00Z"
        receivedAt={NOW - 20 * MINUTE}
        onExpire={() => {}}
      />,
    )
    expect(screen.getByText("00:40:00")).toBeTruthy()
  })

  it("picks up a revalidated status without remounting", () => {
    const props = { resetsAt: "2026-08-13T11:00:00Z", onExpire: () => {} }
    const { rerender } = render(
      <DailyCountdown {...props} serverNow="2026-08-13T10:00:00Z" receivedAt={NOW - 20 * MINUTE} />,
    )
    // The fresh response says only 30 minutes are left (the client clock drifted), received now.
    rerender(<DailyCountdown {...props} serverNow="2026-08-13T10:30:00Z" receivedAt={NOW} />)
    expect(screen.getByText("00:30:00")).toBeTruthy()
  })

  it("keeps asking for the new day while it sits at zero", () => {
    const onExpire = vi.fn()
    render(
      <DailyCountdown
        resetsAt="2026-08-13T10:00:02Z"
        serverNow="2026-08-13T10:00:00Z"
        receivedAt={NOW}
        onExpire={onExpire}
      />,
    )
    act(() => {
      vi.advanceTimersByTime(2_000)
    })
    expect(onExpire).toHaveBeenCalledTimes(1)
    // The refresh came back with the same resets_at: no new call every second, but one per retry
    // window.
    act(() => {
      vi.advanceTimersByTime(9_000)
    })
    expect(onExpire).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(onExpire).toHaveBeenCalledTimes(2)
  })
})
