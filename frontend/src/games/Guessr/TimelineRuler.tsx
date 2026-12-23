import type { KeyboardEvent } from "react"
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { useNonPassiveWheel } from "../shared/useNonPassiveWheel"
import { usePointerGestures } from "../shared/usePointerGestures"
import {
  buildTicks,
  dayIndexToX as rulerDayIndexToX,
  easeOutCubic,
  xToDayIndex as rulerXToDayIndex,
} from "./rulerMath"
import type { Tick } from "./rulerMath"
import { dayIndexFromIso, isoFromDayIndex, todayDayIndex } from "./timeMath"
import { MinusIcon, PlusIcon } from "../shared/icons"
import { prefersReducedMotion } from "../../motion"

// Zoom is expressed as pixels-per-day, the direct analog of MapPicker.tsx's MapLibre zoom level -
// same "zoom anchored under the cursor/pinch midpoint" UX principle, implemented by hand here since
// this is a custom ruler rather than a map library.
const MIN_PX_PER_DAY = 0.02 // ~80+ years visible across a typical viewport
const MAX_PX_PER_DAY = 60 // a single day comfortably fills a tap target
const DEFAULT_PX_PER_DAY = 2.2 // starting zoom - months visible, matches the "month" LOD tier

type Viewport = { pxPerDay: number; centerDayIndex: number }

const WHEEL_ZOOM_SENSITIVITY = 0.0015
const CLICK_MOVEMENT_THRESHOLD_PX = 6
const REVEAL_ANIMATION_MS = 500
// A fixed multiplicative
// step per click/tap, same "anchor stays put" principle as the wheel/pinch gestures below. Bigger
// than a single wheel tick on purpose - a button press is a deliberate, discrete action (not a
// continuous gesture the player can just keep doing), so it should visibly move the needle.
const ZOOM_BUTTON_FACTOR = 2.5
// How close to the ruler's edge a keyboard-moved pick may get before the view recenters on it.
const KEYBOARD_EDGE_PX = 40
// Short and snappy - long enough that the jump reads as a move rather than a cut, short enough that
// mashing the button repeatedly doesn't feel laggy.
const ZOOM_BUTTON_ANIMATION_MS = 220
// After a reveal, the two markers should span roughly this fraction of the ruler's width once
// fitted - mirrors MapPicker.tsx's fitBounds(..., { padding: 48 }).
const REVEAL_FIT_FRACTION = 0.7

// Plain DOM (unlike MapPicker.tsx's canvas-rendered MapLibre markers), so these reference the
// design tokens directly - `.dark` on <html> resolves the guess marker's color automatically.
const GUESS_MARKER_COLOR = "var(--color-primary)"
const ACTUAL_MARKER_COLOR = "var(--color-reveal-actual)"

// The ruler is a full-width bar pinned to the bottom of the screen. Its height and the two derived
// bottom offsets live here together so a height change is a single edit, not a hunt across files.
// Each also adds the device's bottom safe area (the iPhone home indicator; 0 elsewhere): the bar
// grows by it, filled by a surface-colored bottom border - a border rather than padding, since the
// ticks/markers are absolutely positioned against the padding box and would ignore padding.
const RULER_HEIGHT_CLASS =
  "h-[calc(7rem_+_env(safe-area-inset-bottom))] md:h-[calc(9rem_+_env(safe-area-inset-bottom))] border-b-[length:env(safe-area-inset-bottom)] border-b-surface"
// Exactly the ruler's own height (112/144px + safe area) - for anything that must stop flush
// against its top edge, with no gap (the asset photo wrapper: a gap there would show bare
// `--color-app-bg` through a sliver between the photo and the ruler instead of the photo running
// right up to it).
export const RULER_BOTTOM_CLASS =
  "bottom-[calc(7rem_+_env(safe-area-inset-bottom))] md:bottom-[calc(9rem_+_env(safe-area-inset-bottom))]"
// Ruler height + a 12px breathing gap - for floating controls that sit just above the ruler
// (the confirm button / result card), which do want visible space between them and it.
export const ABOVE_RULER_BOTTOM_CLASS =
  "bottom-[calc(124px_+_env(safe-area-inset-bottom))] md:bottom-[calc(156px_+_env(safe-area-inset-bottom))]"
// Above the zoom buttons too (44px plus an 8px gap) - for Fullguessr's map, which shares their corner.
export const ABOVE_RULER_BUTTONS_BOTTOM_CLASS =
  "bottom-[calc(176px_+_env(safe-area-inset-bottom))] md:bottom-[calc(208px_+_env(safe-area-inset-bottom))]"
// How tall that map gets when expanded: a share of the screen, but never so much that it reaches
// the badges along the top edge.
export const ABOVE_RULER_BUTTONS_HEIGHT_CLASS =
  "h-[min(60dvh,calc(100dvh_-_250px_-_env(safe-area-inset-bottom)_-_env(safe-area-inset-top)))] md:h-[min(60dvh,calc(100dvh_-_290px_-_env(safe-area-inset-bottom)_-_env(safe-area-inset-top)))]"

interface TimelineRulerProps {
  selected: string | null // ISO date (yyyy-mm-dd)
  onSelectedChange: (iso: string) => void
  actual?: string | null // ISO date, only set once revealed
  disabled?: boolean
  // Hidden in the rounds-review screen - that ruler is permanently `disabled` as a
  // read-only replay, not mid-guess, so a control that changes its own zoom doesn't belong there.
  // Defaults to true so every live-play call site gets it for free.
  showZoomControls?: boolean
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function TimelineRuler({
  selected,
  onSelectedChange,
  actual = null,
  disabled = false,
  showZoomControls = true,
}: TimelineRulerProps) {
  const { t, i18n } = useTranslation()
  const reduceMotion = prefersReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)

  const [containerWidth, setContainerWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 800,
  )
  // Zoom and center are one value: zooming keeps the day under the cursor/anchor in place, so every
  // zoom recomputes the center against it.
  const [viewport, setViewport] = useState<Viewport>(() => ({
    pxPerDay: DEFAULT_PX_PER_DAY,
    centerDayIndex: todayDayIndex(),
  }))
  const { pxPerDay, centerDayIndex } = viewport
  // A cleared reveal means a new round: back to the starting zoom around today, rather than
  // zoomed in on the last answer.
  const [prevActual, setPrevActual] = useState(actual)
  if (actual !== prevActual) {
    setPrevActual(actual)
    if (actual === null) {
      setViewport({ pxPerDay: DEFAULT_PX_PER_DAY, centerDayIndex: todayDayIndex() })
    }
  }
  // Read by the wheel handler below, which can fire several times between two renders (a trackpad
  // easily does): each event has to build on the previous one's result, not on the render-time
  // value all of them would otherwise share. The handler writes it straight away; every render
  // re-syncs it with whatever the other gestures/animations set. Same pattern as AssetPhoto.tsx.
  const viewportRef = useRef(viewport)
  viewportRef.current = viewport

  function applyWheelViewport(next: Viewport) {
    viewportRef.current = next
    setViewport(next)
  }

  // Start-of-gesture snapshots - captured in onDragStart/onPinchStart below, read in the matching
  // .../Move callback. usePointerGestures owns pointer capture/classification (drag vs. pinch,
  // capture, the pinch->drag restart transition); this component owns what a drag/pinch actually
  // does to pxPerDay/centerDayIndex - the 1D analog of AssetPhoto.tsx's 2D translate+scale.
  const dragStartCenterDayIndexRef = useRef(0)
  const pinchStartRef = useRef<{
    startDistance: number
    startPxPerDay: number
    anchorDayIndex: number
  } | null>(null)
  const revealAnimationFrameRef = useRef<number | null>(null)
  const zoomAnimationFrameRef = useRef<number | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width) setContainerWidth(width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useNonPassiveWheel(containerRef, (e) => {
    if (disabled) return
    e.preventDefault()

    // A trackpad's two-finger horizontal swipe arrives as deltaX on the same wheel event a mouse
    // wheel/pinch sends deltaY on - treat a deltaX-dominant event as panning the ruler sideways
    // instead of zooming, the same gesture MoreOrLess/Geoguessr's own scroll areas don't need
    // (this is the one game screen with genuine horizontal content to pan).
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const current = viewportRef.current
      applyWheelViewport({
        ...current,
        centerDayIndex: current.centerDayIndex + e.deltaX / current.pxPerDay,
      })
      return
    }

    // Computed from the ref, not inside a setViewport updater: updaters must be pure (StrictMode
    // runs them twice).
    const rect = containerRef.current!.getBoundingClientRect()
    const cursorOffset = e.clientX - rect.left - rect.width / 2
    const prevPxPerDay = viewportRef.current.pxPerDay
    const dayUnderCursor = viewportRef.current.centerDayIndex + cursorOffset / prevPxPerDay
    const factor = Math.exp(-e.deltaY * WHEEL_ZOOM_SENSITIVITY)
    const nextPxPerDay = clamp(prevPxPerDay * factor, MIN_PX_PER_DAY, MAX_PX_PER_DAY)
    const nextCenter = dayUnderCursor - cursorOffset / nextPxPerDay
    applyWheelViewport({ pxPerDay: nextPxPerDay, centerDayIndex: nextCenter })
  })

  function cancelRevealAnimation() {
    if (revealAnimationFrameRef.current !== null) {
      cancelAnimationFrame(revealAnimationFrameRef.current)
      revealAnimationFrameRef.current = null
    }
  }

  function cancelZoomAnimation() {
    if (zoomAnimationFrameRef.current !== null) {
      cancelAnimationFrame(zoomAnimationFrameRef.current)
      zoomAnimationFrameRef.current = null
    }
  }

  // Cleanup only - zoomBy (below) starts/restarts this animation itself on each button press, unlike
  // the reveal animation which is driven by its own effect further down.
  useEffect(() => cancelZoomAnimation, [])

  // Once the actual date is revealed, smoothly pan/zoom so both the guess and actual markers are
  // visible - the ruler's equivalent of MapPicker.tsx's fitBounds() reveal animation.
  const cancelRevealAnimationEvent = useEffectEvent(cancelRevealAnimation)

  // An Effect Event: it reads the viewport just as the animation's start point, so the effect
  // below re-runs only on [actual, selected, containerWidth], not on every tick the animation
  // itself produces.
  const startRevealAnimation = useEffectEvent((actualIso: string, selectedIso: string) => {
    const guessDayIndex = dayIndexFromIso(selectedIso)
    const actualDayIndex = dayIndexFromIso(actualIso)
    const spanDays = Math.max(Math.abs(actualDayIndex - guessDayIndex), 1)
    const targetPxPerDay = clamp(
      (containerWidth * REVEAL_FIT_FRACTION) / spanDays,
      MIN_PX_PER_DAY,
      MAX_PX_PER_DAY,
    )
    const targetCenterDayIndex = (guessDayIndex + actualDayIndex) / 2

    const startPxPerDay = pxPerDay
    const startCenterDayIndex = centerDayIndex
    const startTime = performance.now()

    cancelRevealAnimation()
    function step(now: number) {
      const t = reduceMotion ? 1 : clamp((now - startTime) / REVEAL_ANIMATION_MS, 0, 1)
      const eased = easeOutCubic(t)
      setViewport({
        pxPerDay: startPxPerDay + (targetPxPerDay - startPxPerDay) * eased,
        centerDayIndex: startCenterDayIndex + (targetCenterDayIndex - startCenterDayIndex) * eased,
      })
      if (t < 1) revealAnimationFrameRef.current = requestAnimationFrame(step)
    }
    revealAnimationFrameRef.current = requestAnimationFrame(step)
  })

  useEffect(() => {
    if (!actual || !selected || containerWidth === 0) return
    startRevealAnimation(actual, selected)
    return () => cancelRevealAnimationEvent()
  }, [actual, selected, containerWidth])

  function dayIndexToX(dayIndex: number): number {
    return rulerDayIndexToX(dayIndex, centerDayIndex, pxPerDay, containerWidth)
  }

  function xToDayIndex(x: number): number {
    return rulerXToDayIndex(x, centerDayIndex, pxPerDay, containerWidth)
  }

  // A button has no cursor/pinch position to anchor under, so it anchors on the selected marker (what
  // the player actually cares about keeping in view) if there is one, and the ruler's own center
  // otherwise - same "keep the anchor day at the same on-screen x" math as the wheel handler above,
  // just solved directly from a day index instead of a pixel cursor offset. Unlike the
  // gestures (which are already continuous, driven by the input device itself), a button press is a
  // single discrete jump, so it gets its own short eased animation - same requestAnimationFrame +
  // easeOutCubic shape as the reveal animation above, just a separate ref/duration since a zoom
  // press and a reveal can't happen at the same time (the buttons are `disabled` during reveal) but
  // keeping them independent avoids the two animations fighting over one shared ref if that ever
  // changes.
  function zoomBy(factor: number) {
    if (disabled) return
    const anchorDayIndex = selectedDayIndex ?? centerDayIndex
    const startPxPerDay = pxPerDay
    const startCenterDayIndex = centerDayIndex
    const targetPxPerDay = clamp(startPxPerDay * factor, MIN_PX_PER_DAY, MAX_PX_PER_DAY)
    const targetCenterDayIndex =
      anchorDayIndex - (anchorDayIndex - startCenterDayIndex) * (startPxPerDay / targetPxPerDay)
    const startTime = performance.now()

    cancelZoomAnimation()
    function step(now: number) {
      const t = reduceMotion ? 1 : clamp((now - startTime) / ZOOM_BUTTON_ANIMATION_MS, 0, 1)
      const eased = easeOutCubic(t)
      setViewport({
        pxPerDay: startPxPerDay + (targetPxPerDay - startPxPerDay) * eased,
        centerDayIndex: startCenterDayIndex + (targetCenterDayIndex - startCenterDayIndex) * eased,
      })
      if (t < 1) zoomAnimationFrameRef.current = requestAnimationFrame(step)
    }
    zoomAnimationFrameRef.current = requestAnimationFrame(step)
  }

  const monthFormatter = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { month: "short", timeZone: "UTC" }),
    [i18n.language],
  )

  // Full "day month year" label for the selected-date badge below - same UTC-parse convention as
  // TimelineCard.tsx's date strip, so a selected ISO date reads as the calendar day it represents
  // regardless of the player's own timezone.
  const selectedDateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
    [i18n.language],
  )
  const selectedDateLabel = selected ? selectedDateFormatter.format(new Date(selected)) : null

  const ticks = useMemo<Tick[]>(
    () => buildTicks(pxPerDay, centerDayIndex, containerWidth, monthFormatter),
    [pxPerDay, centerDayIndex, containerWidth, monthFormatter],
  )

  const gesture = usePointerGestures({
    disabled,
    onDragStart: () => {
      dragStartCenterDayIndexRef.current = centerDayIndex
    },
    onDragMove: (point, startPoint) => {
      const dx = point.x - startPoint.x
      setViewport((v) => ({
        ...v,
        centerDayIndex: dragStartCenterDayIndexRef.current - dx / v.pxPerDay,
      }))
    },
    onDragEnd: (point, moved) => {
      if (moved >= CLICK_MOVEMENT_THRESHOLD_PX) return
      const rect = containerRef.current!.getBoundingClientRect()
      const dayIndex = Math.round(xToDayIndex(point.x - rect.left))
      onSelectedChange(isoFromDayIndex(dayIndex))
    },
    onPinchStart: (a, b) => {
      const distance = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
      const midX = (a.x + b.x) / 2
      const rect = containerRef.current!.getBoundingClientRect()
      pinchStartRef.current = {
        startDistance: distance,
        startPxPerDay: pxPerDay,
        anchorDayIndex: xToDayIndex(midX - rect.left),
      }
    },
    onPinchMove: (a, b) => {
      if (!pinchStartRef.current) return
      const distance = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
      const midX = (a.x + b.x) / 2
      const rect = containerRef.current!.getBoundingClientRect()
      const factor = distance / pinchStartRef.current.startDistance
      const nextPxPerDay = clamp(
        pinchStartRef.current.startPxPerDay * factor,
        MIN_PX_PER_DAY,
        MAX_PX_PER_DAY,
      )
      const midOffset = midX - rect.left - containerWidth / 2
      setViewport({
        pxPerDay: nextPxPerDay,
        centerDayIndex: pinchStartRef.current.anchorDayIndex - midOffset / nextPxPerDay,
      })
    },
    onPinchEnd: () => {
      pinchStartRef.current = null
    },
  })

  const selectedDayIndex = selected ? dayIndexFromIso(selected) : null
  const actualDayIndex = actual ? dayIndexFromIso(actual) : null

  // Keyboard equivalent of tapping/zooming the ruler (it's a slider to assistive tech): arrows move
  // the pick a day (Shift: a year), Page Up/Down a month, +/- zoom like the buttons. The view
  // follows the pick once it would leave the visible strip.
  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    if (e.key === "+" || e.key === "=") {
      e.preventDefault()
      zoomBy(ZOOM_BUTTON_FACTOR)
      return
    }
    if (e.key === "-") {
      e.preventDefault()
      zoomBy(1 / ZOOM_BUTTON_FACTOR)
      return
    }
    const step =
      e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowLeft"
          ? -1
          : e.key === "PageUp"
            ? 30
            : e.key === "PageDown"
              ? -30
              : 0
    if (step === 0) return
    e.preventDefault()
    const from = selectedDayIndex ?? Math.round(centerDayIndex)
    const next = from + (e.shiftKey && Math.abs(step) === 1 ? step * 365 : step)
    onSelectedChange(isoFromDayIndex(next))
    const x = dayIndexToX(next)
    if (x < KEYBOARD_EDGE_PX || x > containerWidth - KEYBOARD_EDGE_PX) {
      cancelZoomAnimation()
      setViewport((v) => ({ ...v, centerDayIndex: next }))
    }
  }

  return (
    <>
      <div
        ref={containerRef}
        {...gesture}
        // A native <input type="range"> can't draw an open-ended, zoomable ruler of dates.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={t("dateguessr.rulerLabel")}
        aria-valuenow={selectedDayIndex ?? Math.round(centerDayIndex)}
        aria-valuetext={selectedDateLabel ?? t("dateguessr.noDateSelected")}
        aria-disabled={disabled || undefined}
        onKeyDown={handleKeyDown}
        className={`fixed bottom-0 left-0 right-0 z-20 ${RULER_HEIGHT_CLASS} touch-none overflow-hidden border-t border-line bg-surface shadow-card select-none focus-visible:outline-offset-[-2px]`}
      >
        <div className="relative h-full w-full">
          {selectedDateLabel && (
            <div className="pointer-events-none absolute top-2 left-3 z-10 rounded-full bg-badge-bg px-3 py-1 shadow-card md:top-3 md:left-4">
              <span className="font-mono text-[11px] font-bold whitespace-nowrap text-badge-label md:text-[13px]">
                {selectedDateLabel}
              </span>
            </div>
          )}
          {ticks.map((tick) => (
            <div
              key={`${tick.kind}-${tick.dayIndex}`}
              className="pointer-events-none absolute bottom-0 flex flex-col items-center"
              style={{ left: tick.x }}
            >
              {tick.label && (
                <span
                  className={`absolute mb-1 -translate-x-1/2 whitespace-nowrap font-mono pointer-events-none ${
                    tick.kind === "year"
                      ? "text-lg leading-none font-bold text-body md:text-xl md:leading-none"
                      : tick.kind === "month"
                        ? "text-[15px] text-faint"
                        : "text-[13px] text-faint"
                  }`}
                  style={{ bottom: "100%" }}
                >
                  {tick.label}
                </span>
              )}
              <div
                className={`-translate-x-1/2 ${
                  tick.kind === "year"
                    ? "h-14 w-[1.5px] bg-line-strong md:h-20"
                    : tick.kind === "month"
                      ? "h-9 w-px bg-line-strong md:h-12"
                      : "h-4 w-px bg-line md:h-5"
                }`}
              />
            </div>
          ))}

          {selectedDayIndex !== null && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2"
              style={{ left: dayIndexToX(selectedDayIndex) }}
            >
              <div className="h-full w-0.5" style={{ backgroundColor: GUESS_MARKER_COLOR }} />
              <div
                className="absolute top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white shadow-card"
                style={{ backgroundColor: GUESS_MARKER_COLOR }}
              />
            </div>
          )}

          {actualDayIndex !== null && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2"
              style={{ left: dayIndexToX(actualDayIndex) }}
            >
              <div className="h-full w-0.5" style={{ backgroundColor: ACTUAL_MARKER_COLOR }} />
              <div
                className="absolute top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white shadow-card"
                style={{ backgroundColor: ACTUAL_MARKER_COLOR }}
              />
            </div>
          )}
        </div>
      </div>

      {showZoomControls && (
        // Own container, outside the ruler's pointer-capturing div
        // - a tap on these buttons never reaches the pointer-gesture handlers above at all, rather
        // than relying solely on their target-guard. Floats above the ruler, mirroring the confirm
        // button's own ABOVE_RULER_BOTTOM_CLASS positioning (GuessrGameScreen.tsx) but on the right
        // instead of the left, and sized like AssetCarousel's arrow buttons (h-11 w-11 - a real
        // touch target, not a scaled-down desktop control).
        <div className={`fixed ${ABOVE_RULER_BOTTOM_CLASS} edge-right z-30 flex gap-2`}>
          <button
            type="button"
            onClick={() => zoomBy(1 / ZOOM_BUTTON_FACTOR)}
            disabled={disabled}
            aria-label={t("dateguessr.zoomOut")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-surface"
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(ZOOM_BUTTON_FACTOR)}
            disabled={disabled}
            aria-label={t("dateguessr.zoomIn")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-surface"
          >
            <PlusIcon />
          </button>
        </div>
      )}
    </>
  )
}
