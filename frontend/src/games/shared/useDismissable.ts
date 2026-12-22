import type { RefObject } from "react"
import { useEffect, useEffectEvent } from "react"

interface DismissableOptions {
  // Escape dismisses it (default true).
  escape?: boolean
  // Any scroll outside it dismisses it (default false) - for a `fixed` popover positioned from its
  // trigger's on-screen rect, which would visually detach from the trigger once the page moves.
  // Capture phase, so scrolling a nested container counts too (scroll events don't bubble).
  scroll?: boolean
}

// Outside-press / Escape / scroll dismissal for a popover, active only while `open`. A press
// inside `rootRef` (the trigger and the popover both, typically) doesn't count as outside.
//
// While a modal <dialog> opened from inside the popover is up (ReportModal from a row's "..."
// menu, say), nothing dismisses the popover: the modal lives in the top layer but is still a DOM
// descendant, and closing the popover would unmount it mid-use. The modal's own onClose decides.
export function useDismissable(
  open: boolean,
  rootRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  { escape = true, scroll = false }: DismissableOptions = {},
) {
  const dismiss = useEffectEvent(() => onDismiss())

  useEffect(() => {
    if (!open) return
    function modalOpenInside(): boolean {
      return rootRef.current?.querySelector("dialog[open]") != null
    }
    function isInside(target: EventTarget | null): boolean {
      return target instanceof Node && !!rootRef.current?.contains(target)
    }
    function handlePointerDown(e: PointerEvent) {
      if (modalOpenInside() || isInside(e.target)) return
      dismiss()
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || modalOpenInside()) return
      dismiss()
    }
    function handleScroll(e: Event) {
      if (modalOpenInside() || isInside(e.target)) return
      dismiss()
    }
    document.addEventListener("pointerdown", handlePointerDown)
    if (escape) document.addEventListener("keydown", handleKeyDown)
    if (scroll) document.addEventListener("scroll", handleScroll, true)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
      document.removeEventListener("scroll", handleScroll, true)
    }
  }, [open, rootRef, escape, scroll])
}
