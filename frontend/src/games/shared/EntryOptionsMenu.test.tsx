// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { EntryOptionsMenu } from "./EntryOptionsMenu"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

const POPOVER_HEIGHT = 100

function openMenuWithTriggerAt(top: number) {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(POPOVER_HEIGHT)
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top,
    bottom: top + 32,
    left: 300,
    right: 332,
    width: 32,
    height: 32,
    x: 300,
    y: top,
    toJSON: () => ({}),
  })
  render(
    <EntryOptionsMenu>
      <span>Option</span>
    </EntryOptionsMenu>,
  )
  fireEvent.click(screen.getByRole("button", { name: "common.rounds.optionsMenu" }))
  return screen.getByText("Option").parentElement!
}

describe("EntryOptionsMenu", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("opens below the trigger when there is room", () => {
    const popover = openMenuWithTriggerAt(100)
    expect(popover.style.top).toBe(`${100 + 32 + 8}px`)
    expect(popover.style.visibility).toBe("")
  })

  it("opens above the trigger near the bottom edge of the screen", () => {
    const top = window.innerHeight - 40
    const popover = openMenuWithTriggerAt(top)
    expect(popover.style.top).toBe(`${top - 8 - POPOVER_HEIGHT}px`)
  })
})
