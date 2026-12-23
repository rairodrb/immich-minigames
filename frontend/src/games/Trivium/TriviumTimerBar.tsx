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
export function TriviumTimerBar({ durationMs, running }: { durationMs: number; running: boolean }) {
  const { t } = useTranslation()
  return (
    <div
      role="timer"
      aria-label={t("trivium.answerTime", { seconds: durationMs / 1000 })}
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
    >
      <div
        // Its movement is the information itself, so reduced motion leaves it running.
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
  )
}
