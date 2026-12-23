import { useEffect, useState } from "react"
import { prefersReducedMotion } from "../../motion"

/**
 * Animates from 0 to `target` over `durationMs` using an ease-out curve. `target === null` holds
 * the display at 0 (used while waiting on the network before the real value is known).
 */
export function useCountUp(target: number | null, durationMs: number) {
  const [state, setState] = useState({ target, value: 0, done: false })
  // A new target starts over from 0 in this same render, instead of showing one frame of the old
  // count against the new target.
  if (state.target !== target) setState({ target, value: 0, done: false })

  useEffect(() => {
    if (target === null) return
    const reduceMotion = prefersReducedMotion()
    const start = performance.now()
    let raf = 0

    function tick(now: number) {
      const elapsed = now - start
      const t = reduceMotion ? 1 : Math.min(1, elapsed / durationMs)
      const eased = 1 - (1 - t) ** 3
      setState({ target, value: Math.round(eased * (target as number)), done: t >= 1 })
      if (t < 1) raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs])

  return { value: state.value, done: state.done }
}
