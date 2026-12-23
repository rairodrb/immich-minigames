// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"

import { DailyAnswer } from "./DailyAnswer"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

it.each([
  ["person", "daily.leaderboard.answerPerson"],
  ["album", "daily.leaderboard.answerAlbum"],
] as const)("names the %s of the day", (kind, label) => {
  render(<DailyAnswer answer={{ kind, id: "abc", name: "Ana Soto" }} />)
  expect(screen.getByText(label)).toBeInTheDocument()
  expect(screen.getByText("Ana Soto")).toBeInTheDocument()
})
