// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

import type { AppNotification } from "../api/types/notifications"
import { NotificationCard } from "./NotificationCard"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) => (opts?.count ? `${key}:${opts.count}` : key),
    i18n: { language: "en" },
  }),
}))
vi.mock("../games/shared/ImmichLink", () => ({ ImmichLink: () => null }))
vi.mock("../games/shared/PersonAvatar", () => ({ PersonAvatar: () => null }))

const base = { id: "n1", created_at: "2026-01-05T12:00:00Z", read: false }

function show(notification: unknown) {
  return render(
    <MemoryRouter>
      <NotificationCard notification={notification as AppNotification} highlighted={false} />
    </MemoryRouter>,
  )
}

describe("NotificationCard", () => {
  it("lists every person with their age", () => {
    show({
      ...base,
      kind: "birthdays",
      people: [
        { person_id: "p1", name: "Ana", age: 30 },
        { person_id: "p2", name: "Luis", age: 41 },
      ],
    })
    expect(screen.getByText("Ana")).toBeInTheDocument()
    expect(screen.getByText("notifications.birthdays.age:41")).toBeInTheDocument()
  })

  it("lists every streak at risk, even of a mode that no longer exists", () => {
    show({
      ...base,
      kind: "daily_reminder",
      streaks: [
        { game_type: "trivium", mode: "mixed", streak: 9 },
        { game_type: "gone", mode: "old", streak: 2 },
      ],
    })
    expect(screen.getByText("notifications.streakAtRisk.title")).toBeInTheDocument()
    expect(screen.getByText("trivium.title · trivium.modes.mixed")).toBeInTheDocument()
    expect(screen.getByText("gone · old")).toBeInTheDocument()
  })

  it("is a plain reminder without streaks", () => {
    show({ ...base, kind: "daily_reminder", streaks: [] })
    expect(screen.getByText("notifications.dailyReminder.title")).toBeInTheDocument()
  })

  it("skips a kind this version doesn't know", () => {
    const { container } = show({ ...base, kind: "from_the_future" })
    expect(container).toBeEmptyDOMElement()
  })
})
