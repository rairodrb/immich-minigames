import { useEffect, useEffectEvent } from "react"

import { useCountUp } from "../shared/useCountUp"
import { ValueBadge } from "./ValueBadge"

const COUNT_DURATION_MS = 1600

// The count-up reveal of a "count" mode value. Its own component so the animation's per-frame
// re-render stays inside this badge instead of re-rendering the whole game screen for 1.6 s every
// round. `target` is null while the guess's request is in flight (shows 0).
export function CountUpValueBadge({
  target,
  colorClass,
  onDone,
}: {
  target: number | null
  colorClass?: string
  onDone: () => void
}) {
  const { value, done } = useCountUp(target, COUNT_DURATION_MS)

  const notifyDone = useEffectEvent(onDone)
  useEffect(() => {
    if (done) notifyDone()
  }, [done])

  return <ValueBadge value={value} kind="count" colorClass={colorClass} />
}
