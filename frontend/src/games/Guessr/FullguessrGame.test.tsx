// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { GameType, Mode } from "../../api/types/common"
import { FullguessrGame } from "./FullguessrGame"

const submitGuess = vi.fn()

vi.mock("../shared/useRoundGame", () => ({
  useRoundGame: () => ({
    screen: "playing",
    busy: false,
    game: { id: "g", score: 0, config: {} },
    round: { id: "r", game_type: GameType.Guessr, mode: Mode.Fullguessr, asset_ids: ["a"] },
    phase: "guessing",
    revealed: false,
    submitGuess,
  }),
}))
vi.mock("../shared/GuardedBackButton", () => ({ GuardedBackButton: () => null }))
// MapLibre needs WebGL - what matters here is only that a pin can arrive.
vi.mock("./MapPicker", () => ({
  MapPicker: ({ onPinChange }: { onPinChange: (pin: { lat: number; lng: number }) => void }) => (
    <button onClick={() => onPinChange({ lat: 1, lng: 2 })}>map</button>
  ),
}))

const pickPlace = () => fireEvent.click(screen.getByText("map"))
const pickDate = () => fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" })
const confirm = () => screen.getByRole("button", { name: "common.confirmGuess" })

describe("FullguessrGame", () => {
  beforeEach(() => {
    submitGuess.mockClear()
    render(<FullguessrGame />)
  })

  it.each([
    ["place first", pickPlace, pickDate],
    ["date first", pickDate, pickPlace],
  ])("only confirms once both are marked, %s", (_, first, second) => {
    expect(confirm()).toBeDisabled()
    first()
    expect(confirm()).toBeDisabled()
    second()
    expect(confirm()).toBeEnabled()

    fireEvent.click(confirm())

    expect(submitGuess).toHaveBeenCalledWith({
      latitude: 1,
      longitude: 2,
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })
  })
})
