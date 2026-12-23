// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { StrictMode } from "react"
import type { ReactNode } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"

import { Modal, ModalTitle } from "./Modal"

function backdropOf(card: HTMLElement): HTMLElement {
  return card.parentElement!
}

function renderModal(onClose: () => void, children?: ReactNode) {
  render(
    <Modal onClose={onClose}>
      <ModalTitle>Title</ModalTitle>
      <p>Some text</p>
      {children}
    </Modal>,
  )
  return screen.getAllByTestId("modal-card").at(-1)!
}

describe("Modal", () => {
  it("is an open dialog named by its title", () => {
    renderModal(vi.fn())
    const dialog = screen.getByRole("dialog", { name: "Title" })
    expect(dialog).toHaveAttribute("open")
  })

  it("closes on a press that starts and ends on the backdrop", () => {
    const onClose = vi.fn()
    const backdrop = backdropOf(renderModal(onClose))
    fireEvent.pointerDown(backdrop)
    fireEvent.click(backdrop)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("stays open when a press inside the card is released over the backdrop", () => {
    // What selecting text and dragging past the card's edge looks like: the click lands on the
    // common ancestor, the backdrop itself.
    const onClose = vi.fn()
    const card = renderModal(onClose)
    fireEvent.pointerDown(card)
    fireEvent.click(backdropOf(card))
    expect(onClose).not.toHaveBeenCalled()
  })

  it("stays open on a click inside the card", () => {
    const onClose = vi.fn()
    const card = renderModal(onClose)
    fireEvent.pointerDown(card)
    fireEvent.click(card)
    expect(onClose).not.toHaveBeenCalled()
  })

  it("closes once on Escape, even if the dialog also reports cancel", () => {
    const onClose = vi.fn()
    const card = renderModal(onClose)
    fireEvent.keyDown(card, { key: "Escape" })
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("closes on the dialog's own cancel request", () => {
    const onClose = vi.fn()
    renderModal(onClose)
    const cancel = new Event("cancel", { cancelable: true })
    fireEvent(screen.getByRole("dialog"), cancel)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(cancel.defaultPrevented).toBe(true)
  })

  it("ignores other keys", () => {
    const onClose = vi.fn()
    fireEvent.keyDown(renderModal(onClose), { key: "Enter" })
    expect(onClose).not.toHaveBeenCalled()
  })

  it("keeps clicks and keys from reaching the component tree around it", () => {
    const onOuterClick = vi.fn()
    const onOuterKeyDown = vi.fn()
    render(
      <div role="presentation" onClick={onOuterClick} onKeyDown={onOuterKeyDown}>
        <Modal onClose={vi.fn()}>
          <button type="button">Inside</button>
        </Modal>
      </div>,
    )
    const button = screen.getByRole("button", { name: "Inside" })
    fireEvent.click(button)
    fireEvent.keyDown(button, { key: "Enter" })
    expect(onOuterClick).not.toHaveBeenCalled()
    expect(onOuterKeyDown).not.toHaveBeenCalled()
  })

  it("closes only the innermost modal when two are nested", () => {
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(
      <Modal onClose={onCloseOuter}>
        <Modal onClose={onCloseInner}>inner</Modal>
      </Modal>,
    )
    fireEvent.keyDown(screen.getAllByTestId("modal-card")[1]!, { key: "Escape" })
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
  })

  it("bare variant closes on a tap anywhere", () => {
    const onClose = vi.fn()
    render(
      <Modal onClose={onClose} variant="bare" ariaLabel="Photo">
        <img alt="" data-testid="photo" />
      </Modal>,
    )
    fireEvent.click(screen.getByTestId("photo"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("returns focus to the element that had it before opening", () => {
    function Harness({ open }: { open: boolean }) {
      return (
        <>
          <button type="button">Opener</button>
          {open && (
            <Modal onClose={vi.fn()}>
              <button type="button">Inside</button>
            </Modal>
          )}
        </>
      )
    }
    const { rerender } = render(<Harness open={false} />)
    const opener = screen.getByRole("button", { name: "Opener" })
    opener.focus()
    rerender(<Harness open />)
    screen.getByRole("button", { name: "Inside" }).focus()
    rerender(<Harness open={false} />)
    expect(document.activeElement).toBe(opener)
  })

  it("survives StrictMode's effect remount, whose close event arrives late", async () => {
    // Browsers dispatch `close` in a later task, so the remount's showModal() runs before the
    // close() from the first cleanup reports in. jsdom has neither method: mimic the browser.
    const proto = HTMLDialogElement.prototype as Partial<HTMLDialogElement>
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "")
    }
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open")
      setTimeout(() => this.dispatchEvent(new Event("close")))
    }
    try {
      const onClose = vi.fn()
      render(
        <StrictMode>
          <Modal onClose={onClose}>
            <ModalTitle>Title</ModalTitle>
          </Modal>
        </StrictMode>,
      )
      await act(() => new Promise((resolve) => setTimeout(resolve)))
      expect(onClose).not.toHaveBeenCalled()
      expect(screen.getByRole("dialog", { name: "Title" })).toHaveAttribute("open")
    } finally {
      delete proto.showModal
      delete proto.close
    }
  })
})
