import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

// Thin bar that drains from full to empty over the answer window - painted with --color-primary
// (the app's CTA indigo), the one place on this screen that's deliberately still that color since
// it's the only thing here that isn't itself clickable (see TriviumOption.tsx for why the options
// themselves avoid it).
//
// A single CSS animation (index.css's `trivium-timer-drain`) rather than a value pushed from
// JS every frame: driving it from state re-rendered the whole game screen at 60 fps. It sits paused
// at full until the alternatives are up, runs for exactly `durationMs`, and pauses again the
// moment a guess goes in - freezing where it was, which is what the player sees during the reveal.
// TriviumGame.tsx's own timeout is what actually submits on expiry; this is only the picture of it.
// The parent keys it by round, so every round starts a fresh animation from full.
//
// `transform: scaleX` (compositor-only), not `width` - animating width forces layout on every
// frame, which iOS Safari in particular can end up dropping/batching until the next user
// interaction (the bar looked frozen, then snapped to the right place on tap).
// The countdown shows as a number only over the last few seconds, next to the bar.
const LOW_TIME_SECONDS = 5

// Whole seconds left in the answer window, counting only the time the bar actually ran. Ticks a few
// times a second, re-rendering just this bar - the screen itself still never re-renders per frame.
function useSecondsLeft(durationMs: number, running: boolean): number {
  const elapsedRef = useRef(0)
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(durationMs / 1000))
  useEffect(() => {
    if (!running) return
    const startedAt = performance.now()
    const before = elapsedRef.current
    const timer = setInterval(() => {
      const elapsed = before + performance.now() - startedAt
      setSecondsLeft(Math.max(0, Math.ceil((durationMs - elapsed) / 1000)))
    }, 250)
    return () => {
      clearInterval(timer)
      elapsedRef.current = before + performance.now() - startedAt
    }
  }, [running, durationMs])
  return secondsLeft
}

export function TriviumTimerBar({ durationMs, running }: { durationMs: number; running: boolean }) {
  const { t } = useTranslation()
  const secondsLeft = useSecondsLeft(durationMs, running)
  const low = secondsLeft <= LOW_TIME_SECONDS
  return (
    <div
      role="timer"
      aria-label={t("trivium.timeLeft", { seconds: secondsLeft })}
      className="flex w-full items-center gap-2"
    >
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
        <div
          // Its movement is the countdown itself, so reduced motion leaves it running.
          data-essential-motion=""
          className="h-full w-full origin-left rounded-full bg-primary"
          style={{
            animationName: "trivium-timer-drain",
            animationDuration: `${durationMs}ms`,
            animationTimingFunction: "linear",
            animationFillMode: "forwards",
            animationPlayState: running ? "running" : "paused",
          }}
        />
      </div>
      {/* Space kept even while hidden, so the bar doesn't jump shorter when it appears. */}
      <span
        aria-hidden="true"
        className={`w-5 text-right font-mono text-xs font-bold text-danger tabular-nums ${low ? "" : "invisible"}`}
      >
        {secondsLeft}
      </span>
    </div>
  )
}
