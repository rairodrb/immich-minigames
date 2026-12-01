import type { KeyboardEvent, MouseEvent, PointerEvent } from "react"
import { useRef } from "react"

// Click-outside-to-close for a modal's backdrop, spread onto the overlay element itself.
//
// A plain `onClick={onClose}` on the overlay also fires for a press that *started* inside the card
// and was released over the backdrop - selecting text and dragging a little too far, say. The
// browser dispatches that click on the nearest common ancestor of the press and the release, which
// is the overlay, and the card's own stopPropagation isn't on that path. So the press has to have
// started on the backdrop too, not just ended there.
//
// Escape closes it too, for keyboard users - caught as it bubbles up from whatever has focus inside
// the modal, and stopped there so a modal opened on top of another only closes itself. The overlay
// is `role="presentation"`: it's a mouse shortcut, not a control of its own.
export function useBackdropDismiss(onDismiss: () => void) {
  const pressedOnBackdropRef = useRef(false)
  return {
    role: "presentation" as const,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      onDismiss()
    },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      pressedOnBackdropRef.current = e.target === e.currentTarget
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const pressedOnBackdrop = pressedOnBackdropRef.current
      pressedOnBackdropRef.current = false
      if (pressedOnBackdrop && e.target === e.currentTarget) onDismiss()
    },
  }
}
