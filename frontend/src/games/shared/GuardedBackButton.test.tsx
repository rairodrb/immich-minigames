// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { RouterProvider, createMemoryRouter } from "react-router-dom"

import { GuardedBackButton } from "./GuardedBackButton"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

// Menu -> mid-round game, the history a player actually has when pressing the system back button.
function renderMidRound(onExit = vi.fn()) {
  const router = createMemoryRouter(
    [
      { path: "/", element: <p>menu</p> },
      { path: "/login", element: <p>login</p> },
      { path: "/game", element: <GuardedBackButton onExit={onExit} /> },
    ],
    { initialEntries: ["/", "/game"], initialIndex: 1 },
  )
  render(<RouterProvider router={router} />)
  return { router, onExit }
}

describe("GuardedBackButton", () => {
  it("asks before the browser's back button leaves mid-round, and stays on cancel", async () => {
    const { router } = renderMidRound()
    await act(() => router.navigate(-1))
    expect(screen.getByRole("dialog", { name: "common.exitConfirm.title" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "common.exitConfirm.cancel" }))
    expect(router.state.location.pathname).toBe("/game")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("leaves once confirmed", async () => {
    const { router } = renderMidRound()
    await act(() => router.navigate(-1))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "common.exitConfirm.confirm" }))
    })
    expect(router.state.location.pathname).toBe("/")
  })

  it("lets an expired session through to the login page", async () => {
    const { router } = renderMidRound()
    await act(() => router.navigate("/login"))
    expect(router.state.location.pathname).toBe("/login")
  })

  it("its own back button exits to the idle screen without navigating", () => {
    const { router, onExit } = renderMidRound()
    fireEvent.click(screen.getByRole("button", { name: "common.back" }))
    fireEvent.click(screen.getByRole("button", { name: "common.exitConfirm.confirm" }))
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(router.state.location.pathname).toBe("/game")
  })
})
