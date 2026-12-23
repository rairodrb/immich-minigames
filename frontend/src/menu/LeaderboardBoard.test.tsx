// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

import { LeaderboardBoard } from "./LeaderboardBoard"
import type { BoardEntry } from "./LeaderboardBoard"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}))
vi.mock("../auth/useAuth", () => ({ useAuth: () => ({ user: { username: "user2" } }) }))

const entries = (count: number): BoardEntry[] =>
  Array.from({ length: count }, (_, i) => ({
    rank: i + 1,
    username: `user${i + 1}`,
    skin_person_id: null,
    best_score: 25000 - i,
  }))

describe("LeaderboardBoard", () => {
  it("lists everyone in rank order", () => {
    render(<LeaderboardBoard entries={entries(5)} />)
    const rows = screen.getAllByRole("listitem")
    expect(rows).toHaveLength(5)
    expect(rows[0]).toHaveTextContent("user1")
    expect(rows[0]).toHaveTextContent("25,000")
  })

  it("marks the account that is looking", () => {
    render(<LeaderboardBoard entries={entries(4)} />)
    const mine = screen.getByText("leaderboard.you").closest("li")
    expect(mine).toHaveTextContent("user2")
  })

  it("shows a streak only when there is one", () => {
    const [first, second, third] = entries(3) as [BoardEntry, BoardEntry, BoardEntry]
    render(
      <LeaderboardBoard entries={[{ ...first, streak: 4 }, { ...second, streak: null }, third]} />,
    )
    expect(screen.getAllByText(/🔥/)).toHaveLength(1)
  })

  it("says so when nobody has played, and names deleted accounts", () => {
    const { rerender } = render(<LeaderboardBoard entries={[]} />)
    expect(screen.getByText("leaderboard.empty")).toBeInTheDocument()
    rerender(<LeaderboardBoard entries={[{ ...entries(1)[0]!, username: null }]} />)
    expect(screen.getByText("common.deletedAccount")).toBeInTheDocument()
  })

  it("links to a game only where there is one to look at", () => {
    const [first, second] = entries(2) as [BoardEntry, BoardEntry]
    render(
      <MemoryRouter>
        <LeaderboardBoard
          entries={[
            { ...first, game_id: "g1" },
            { ...second, game_id: null },
          ]}
          gameHref={(id) => `/x/${id}`}
        />
      </MemoryRouter>,
    )
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/x/g1"])
  })
})
