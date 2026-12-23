import type { ReactNode } from "react"
import { createContext, useContext, useEffectEvent, useId, useLayoutEffect, useRef } from "react"

const ModalTitleIdContext = createContext<string | undefined>(undefined)

interface ModalProps {
  onClose: () => void
  children: ReactNode
  // "card" (default): the app's usual centered surface card over a tinted backdrop - a press that
  // starts and ends on the backdrop closes it. "bare": no card, a near-black backdrop, and a tap
  // anywhere closes it (a child that must not close it stops the click itself) - the full-photo
  // view.
  variant?: "card" | "bare"
  // Extra classes for the card (width, max height/scroll). Defaults to max-w-sm.
  cardClassName?: string
  // The fade/slide-in entrance some modals use.
  animated?: boolean
  // Accessible name when there's no <ModalTitle> to point at.
  ariaLabel?: string
}

// A native modal <dialog> opened with showModal(): the browser puts it in the top layer (so no
// ancestor's stacking context or overflow can paint over or clip it, wherever it's rendered from),
// makes everything behind it inert, moves focus into it and keeps Tab inside it, and gives it
// role="dialog" + aria-modal for free. Mounting the component is what opens it; unmounting closes
// it and returns focus to whatever had it before.
//
// The <dialog> itself spans the viewport with a transparent ::backdrop; the tint is drawn by an
// inner overlay element instead, so it can use the theme's color tokens and the existing entrance
// keyframes (custom properties on ::backdrop aren't reliably inherited in older browsers).
export function Modal({
  onClose,
  children,
  variant = "card",
  cardClassName = "max-w-sm",
  animated = false,
  ariaLabel,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pressedOnBackdropRef = useRef(false)
  // Called from the native listeners below, which are attached once - an effect event so they
  // always reach the latest onClose without re-attaching on every render.
  const onCloseEvent = useEffectEvent(() => onClose())
  // One close request -> one onClose, even when both Escape's keydown and the dialog's own
  // cancel/close events report it.
  const closeRequestedRef = useRef(false)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    function requestClose() {
      if (closeRequestedRef.current) return
      closeRequestedRef.current = true
      onCloseEvent()
    }
    // Escape with focus outside the dialog's content (e.g. after clicking plain text in it) never
    // reaches the keydown handler below, but the browser still turns it into `cancel`. The native
    // close is cancelled: React decides when this unmounts.
    function handleCancel(e: Event) {
      e.preventDefault()
      requestClose()
    }
    // Some browsers force-close a dialog on a repeated Escape without user activation, ignoring
    // the cancelled `cancel` above - keep React in step when that happens. `close` is dispatched
    // in a later task, so one fired by a previous cleanup's close() can land after this effect
    // reopened the dialog (StrictMode remounts every effect in dev) - a dialog that is open
    // again was not closed.
    function handleClose() {
      if (dialog?.open) return
      requestClose()
    }
    dialog.addEventListener("cancel", handleCancel)
    dialog.addEventListener("close", handleClose)
    closeRequestedRef.current = false
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal()
    } else {
      // jsdom has no showModal.
      dialog.setAttribute("open", "")
    }

    return () => {
      dialog.removeEventListener("cancel", handleCancel)
      dialog.removeEventListener("close", handleClose)
      if (typeof dialog.close === "function" && dialog.open) dialog.close()
      if (previouslyFocused?.isConnected) previouslyFocused.focus()
    }
  }, [])

  const overlayBase = "flex h-full w-full items-center justify-center"
  const backdropAnimation = animated ? " animate-[modal-backdrop-in_200ms_ease-out]" : ""

  return (
    // The handlers only contain events and handle Escape - the dialog itself isn't a control.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      aria-labelledby={ariaLabel ? undefined : titleId}
      aria-label={ariaLabel}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent"
      // React's synthetic events bubble along the component tree, not the DOM's: without this, a
      // click or key press inside a modal rendered from within a clickable/keyboard-operable
      // element (Timeline's cards, say) would also trigger that element's own handlers.
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key !== "Escape") return
        e.preventDefault()
        if (closeRequestedRef.current) return
        closeRequestedRef.current = true
        onClose()
      }}
    >
      <ModalTitleIdContext.Provider value={titleId}>
        {variant === "bare" ? (
          // A tap anywhere closes it, the photo included.
          <div
            className={`${overlayBase} bg-black/90 p-6`}
            role="presentation"
            onClick={() => onClose()}
          >
            {children}
          </div>
        ) : (
          <div
            className={`${overlayBase} bg-ink/40 px-6${backdropAnimation}`}
            role="presentation"
            // A plain onClick on the backdrop also fires for a press that *started* inside the card
            // and was released over the backdrop - selecting text and dragging a little too far.
            // The browser dispatches that click on the nearest common ancestor of the press and the
            // release, which is this overlay. So the press has to have started here too.
            onPointerDown={(e) => {
              pressedOnBackdropRef.current = e.target === e.currentTarget
            }}
            onClick={(e) => {
              const pressedOnBackdrop = pressedOnBackdropRef.current
              pressedOnBackdropRef.current = false
              if (pressedOnBackdrop && e.target === e.currentTarget) onClose()
            }}
          >
            <div
              data-testid="modal-card"
              className={`w-full rounded-2xl border border-line-soft bg-surface p-6 shadow-card ${cardClassName}${
                animated ? " animate-[modal-card-in_260ms_ease-out]" : ""
              }`}
            >
              {children}
            </div>
          </div>
        )}
      </ModalTitleIdContext.Provider>
    </dialog>
  )
}

// The modal's heading, wired up as the dialog's accessible name.
export function ModalTitle({
  children,
  className = "",
}: {
  children: ReactNode
  className?: string
}) {
  const id = useContext(ModalTitleIdContext)
  return (
    <h2 id={id} className={`text-lg font-bold text-ink ${className}`}>
      {children}
    </h2>
  )
}
