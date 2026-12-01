import { useEffect, useRef, useState } from "react"

interface DailyCountdownProps {
  resetsAt: string
  serverNow: string
  // Local Date.now() at which the status carrying serverNow arrived - see DailyStatusOut.
  receivedAt: number
  onExpire: () => void
}

// While the countdown sits at zero, how often to ask for the new day again. The first refresh can
// fail, or land a few ms before the backend's own cutover and come back with the same resets_at.
const EXPIRED_RETRY_MS = 10_000

function pad(n: number): string {
  return String(n).padStart(2, "0")
}

// What's left until resetsAt, computed off the backend's own resets_at/server_now rather than the
// client's clock alone (a skewed client clock would otherwise show a wrong countdown, or one that
// never reaches zero). Only the time elapsed *since that response arrived* comes from the local
// clock - which is what keeps a status served from cache, minutes after it was fetched, from
// showing those minutes on top.
function remainingMsAt(now: number, resetsAt: string, serverNow: string, receivedAt: number) {
  const offsetMs = new Date(resetsAt).getTime() - new Date(serverNow).getTime()
  return offsetMs - (now - receivedAt)
}

// HH:mm:ss countdown to the next daily reset. Always reads the latest props, so a revalidated
// status (fresh server_now/received_at, or the next day's resets_at) takes effect on the next tick
// with no remount needed.
export function DailyCountdown({ resetsAt, serverNow, receivedAt, onExpire }: DailyCountdownProps) {
  const [remainingMs, setRemainingMs] = useState(() =>
    remainingMsAt(Date.now(), resetsAt, serverNow, receivedAt),
  )
  const onExpireRef = useRef(onExpire)
  onExpireRef.current = onExpire
  // When onExpire last fired, null while the countdown is still running.
  const lastExpireAtRef = useRef<number | null>(null)

  useEffect(() => {
    function tick() {
      const now = Date.now()
      const remaining = remainingMsAt(now, resetsAt, serverNow, receivedAt)
      setRemainingMs(remaining)
      if (remaining > 0) {
        lastExpireAtRef.current = null
        return
      }
      const lastExpireAt = lastExpireAtRef.current
      if (lastExpireAt === null || now - lastExpireAt >= EXPIRED_RETRY_MS) {
        lastExpireAtRef.current = now
        onExpireRef.current()
      }
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [resetsAt, serverNow, receivedAt])

  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return (
    <span className="font-mono text-sm tabular-nums text-muted">
      {pad(hours)}:{pad(minutes)}:{pad(seconds)}
    </span>
  )
}
