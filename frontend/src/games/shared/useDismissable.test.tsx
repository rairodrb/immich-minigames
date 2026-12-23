// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { useRef } from "react"
import { fireEvent, render, screen } from "@testing-library/react"

import { Modal } from "./Modal"
import { useDismissable } from "./useDismissable"

function Popover({
  open = true,
  onDismiss,
  scroll = false,
  escape = true,
  withModal = false,
}: {
  open?: boolean
  onDismiss: () => void
  scroll?: boolean
  escape?: boolean
  withModal?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  useDismissable(open, rootRef, onDismiss, { scroll, escape })
  return (
    <>
      <div data-testid="outside">outside</div>
      <div ref={rootRef} data-testid="root">
        <span data-testid="inside">inside</span>
        {withModal && (
          <Modal onClose={vi.fn()}>
            <span data-testid="in-modal">modal</span>
          </Modal>
        )}
      </div>
    </>
  )
}

describe("useDismissable", () => {
  it("dismisses on a press outside, not inside", () => {
    const onDismiss = vi.fn()
    render(<Popover onDismiss={onDismiss} />)
    fireEvent.pointerDown(screen.getByTestId("inside"))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.pointerDown(screen.getByTestId("outside"))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("dismisses on Escape unless disabled", () => {
    const onDismiss = vi.fn()
    const { rerender } = render(<Popover onDismiss={onDismiss} />)
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    rerender(<Popover onDismiss={onDismiss} escape={false} />)
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("dismisses on an outside scroll only when asked to", () => {
    const onDismiss = vi.fn()
    const { rerender } = render(<Popover onDismiss={onDismiss} />)
    fireEvent.scroll(screen.getByTestId("outside"))
    expect(onDismiss).not.toHaveBeenCalled()
    rerender(<Popover onDismiss={onDismiss} scroll />)
    fireEvent.scroll(screen.getByTestId("inside"))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.scroll(screen.getByTestId("outside"))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it("does nothing while closed", () => {
    const onDismiss = vi.fn()
    render(<Popover onDismiss={onDismiss} open={false} />)
    fireEvent.pointerDown(screen.getByTestId("outside"))
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it("stays open while a modal opened from inside it is up", () => {
    const onDismiss = vi.fn()
    render(<Popover onDismiss={onDismiss} scroll withModal />)
    fireEvent.pointerDown(screen.getByTestId("outside"))
    fireEvent.scroll(screen.getByTestId("outside"))
    fireEvent.keyDown(document, { key: "Escape" })
    expect(onDismiss).not.toHaveBeenCalled()
  })
})
