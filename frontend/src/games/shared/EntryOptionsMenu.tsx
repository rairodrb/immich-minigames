import type { ReactNode } from "react"
import { useLayoutEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { useDismissable } from "./useDismissable"
import { MoreIcon } from "./icons"

interface EntryOptionsMenuProps {
  children: ReactNode
  // Extra classes for the "..." trigger button only - e.g. Timeline/TimelineRounds.tsx forces it
  // white since TimelineCard.tsx renders it over a photo, inside a dark circular backdrop. Never
  // apply this kind of override at the wrapper/ancestor level with a descendant selector - it
  // would just as easily catch the popover's own row buttons (ImmichLink/ReportMenuItem) once
  // open, which live in the same DOM subtree despite `fixed` positioning.
  triggerClassName?: string
}

const POPOVER_WIDTH_PX = 192 // w-48
const POPOVER_GAP_PX = 8

// "..." trigger + popover for a compact row's per-entity actions - "Ver en Immich" and "Reportar".
// Same open/outside-click/Escape mechanics as menu/UserMenu.tsx's account popover, generalized to
// arbitrary row content instead of that component's fixed account/language/theme rows.
//
// The popover itself is positioned as `fixed`, computed from the trigger's own screen position,
// rather than `absolute` relative to this wrapper - this can open from inside a horizontally-
// scrollable container (Immichdle's GuessTable.tsx), whose own `overflow-x-auto` computes
// `overflow-y` to `auto` too (any ancestor with one axis non-`visible` forces the other to `auto`
// as well) and would otherwise silently clip anything `absolute` that spills past its content box.
// `fixed` ignores that entirely - nothing in this tree sets transform/filter/contain, the only
// things that would re-trap it - and outside-click detection doesn't care either (same DOM node,
// same ref; `.contains()` doesn't care about the node's visual position).
export function EntryOptionsMenu({ children, triggerClassName = "" }: EntryOptionsMenuProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [popoverPosition, setPopoverPosition] = useState<{ top: number; left: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  // Measured synchronously before paint so the popover never flashes at the wrong spot on open.
  // Opens below the trigger, or above it when it doesn't fit below (the last rows on screen) -
  // scrolling closes it, so a popover cut off at the bottom edge could never be reached. The
  // popover is already rendered (hidden) by now, so its real height is what decides.
  useLayoutEffect(() => {
    if (!open) {
      setPopoverPosition(null)
      return
    }
    if (!buttonRef.current || !popoverRef.current) return
    const rect = buttonRef.current.getBoundingClientRect()
    const height = popoverRef.current.offsetHeight
    const spaceBelow = window.innerHeight - rect.bottom - POPOVER_GAP_PX * 2
    const spaceAbove = rect.top - POPOVER_GAP_PX * 2
    const openUp = height > spaceBelow && spaceAbove > spaceBelow
    setPopoverPosition({
      top: openUp ? rect.top - POPOVER_GAP_PX - height : rect.bottom + POPOVER_GAP_PX,
      left: Math.max(POPOVER_GAP_PX, rect.right - POPOVER_WIDTH_PX),
    })
  }, [open])

  // Closes on scroll too: a `fixed` popover doesn't move with the page, so it'd visually detach
  // from its trigger - closing it is simpler than tracking position continuously.
  useDismissable(open, rootRef, () => setOpen(false), { scroll: true })

  return (
    <div ref={rootRef} className="relative flex-none">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("common.rounds.optionsMenu")}
        aria-expanded={open}
        className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors before:absolute before:-inset-1.5 before:content-[''] hover:bg-hover-tint ${triggerClassName || "text-muted hover:text-body"}`}
      >
        <MoreIcon />
      </button>

      {open && (
        <div
          ref={popoverRef}
          style={
            popoverPosition
              ? { top: popoverPosition.top, left: popoverPosition.left, width: POPOVER_WIDTH_PX }
              : // First pass, only to be measured by the layout effect above - never painted.
                { top: 0, left: 0, width: POPOVER_WIDTH_PX, visibility: "hidden" }
          }
          className="fixed z-40 rounded-2xl border border-line bg-surface p-2 shadow-card"
        >
          {children}
        </div>
      )}
    </div>
  )
}
