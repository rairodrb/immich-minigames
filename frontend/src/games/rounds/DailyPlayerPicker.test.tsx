// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getDailyLeaderboard } from "../../api/daily"
import { DailyPlayerPicker } from "./DailyPlayerPicker"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key} ${opts.name}` : key),
    i18n: { language: "en" },
  }),
}))
vi.mock("../../auth/useAuth", () => ({
  useAuth: () => ({ user: { username: "me", skin_person_id: null } }),
}))
vi.mock("../../api/daily", () => ({ getDailyLeaderboard: vi.fn() }))

const entry = (rank: number, username: string, game_id: string | null) => ({
  rank,
  username,
  skin_person_id: null,
  best_score: 100 - rank,
  streak: null,
  game_id,
})

function mockBoard(entries: ReturnType<typeof entry>[]) {
  vi.mocked(getDailyLeaderboard).mockResolvedValue({
    date: "2026-01-01",
    today: "2026-01-02",
    entries,
    answer: null,
  })
}

const onSelect = vi.fn()
const renderPicker = (gameId = "g-me") =>
  render(
    <DailyPlayerPicker
      gameType="timeline"
      mode="pictures"
      date="2026-01-01"
      gameId={gameId}
      onSelect={onSelect}
    />,
  )

describe("DailyPlayerPicker", () => {
  beforeEach(() => vi.clearAllMocks())

  it("offers the other games of that daily", async () => {
    mockBoard([entry(1, "ana", "g-ana"), entry(2, "me", "g-me")])
    renderPicker()

    fireEvent.click(await screen.findByRole("button", { name: "common.rounds.playerPicker me" }))
    fireEvent.click(screen.getByRole("button", { name: /ana/ }))

    expect(onSelect).toHaveBeenCalledWith("g-ana")
    expect(screen.queryByRole("list")).toBeNull()
  })

  it("still names the viewer when their game is below the list's cut", async () => {
    mockBoard([entry(1, "ana", "g-ana")])
    renderPicker()

    expect(
      await screen.findByRole("button", { name: "common.rounds.playerPicker me" }),
    ).toBeInTheDocument()
  })

  it("stays out of the way when nobody else played", async () => {
    mockBoard([entry(1, "me", "g-me")])
    const { container } = renderPicker()

    await waitFor(() => expect(getDailyLeaderboard).toHaveBeenCalled())
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })
})
