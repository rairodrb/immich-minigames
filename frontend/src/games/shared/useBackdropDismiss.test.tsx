// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { fireEvent, render, screen } from "@testing-library/react"

import { useBackdropDismiss } from "./useBackdropDismiss"

function Modal({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const backdrop = useBackdropDismiss(onClose)
  return (
    <div data-testid="backdrop" {...backdrop}>
      <div data-testid="card">
        Some text
        {children}
      </div>
    </div>
  )
}

describe("useBackdropDismiss", () => {
  it("closes on a press that starts and ends on the backdrop", () => {
    const onClose = vi.fn()
    render(<Modal onClose={onClose} />)
    const backdrop = screen.getByTestId("backdrop")
    fireEvent.pointerDown(backdrop)
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("stays open when a press inside the card is released over the backdrop", () => {
    // What selecting text and dragging past the card's edge looks like: the click lands on the
    // common ancestor, the backdrop itself.
    const onClose = vi.fn()
    render(<Modal onClose={onClose} />)
    fireEvent.pointerDown(screen.getByTestId("card"))
    fireEvent.click(screen.getByTestId("backdrop"))
    expect(onClose).not.toHaveBeenCalled()
  })

  it("stays open on a click inside the card", () => {
    const onClose = vi.fn()
    render(<Modal onClose={onClose} />)
    const card = screen.getByTestId("card")
    fireEvent.pointerDown(card)
    fireEvent.click(card)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("closes on Escape pressed from inside the card", () => {
    const onClose = vi.fn()
    render(<Modal onClose={onClose} />)
    fireEvent.keyDown(screen.getByTestId("card"), { key: "Escape" })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("ignores other keys", () => {
    const onClose = vi.fn()
    render(<Modal onClose={onClose} />)
    fireEvent.keyDown(screen.getByTestId("card"), { key: "Enter" })
    expect(onClose).not.toHaveBeenCalled()
  })

  it("closes only the innermost modal when two are nested", () => {
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(
      <Modal onClose={onCloseOuter}>
        <Modal onClose={onCloseInner} />
      </Modal>,
    )
    fireEvent.keyDown(screen.getAllByTestId("card")[1]!, { key: "Escape" })
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
  })
})
