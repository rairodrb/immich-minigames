// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { DailyStreakBadge } from "./DailyStreakBadge"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe("DailyStreakBadge", () => {
  it("renders nothing without a streak", () => {
    const { container } = render(<DailyStreakBadge streak={0} playedToday={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("only asks to play today while today's daily is pending", () => {
    const { rerender } = render(<DailyStreakBadge streak={4} playedToday={false} />)
    expect(screen.getByText("4")).toBeInTheDocument()
    expect(screen.getByText("🔥")).toHaveClass("grayscale")
    expect(screen.getByText(/daily\.streakPending/)).toBeInTheDocument()

    rerender(<DailyStreakBadge streak={5} playedToday />)
    expect(screen.getByText("5")).toBeInTheDocument()
    expect(screen.getByText("🔥")).not.toHaveClass("grayscale")
    expect(screen.queryByText(/daily\.streakPending/)).toBeNull()
  })
})
