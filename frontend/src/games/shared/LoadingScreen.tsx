import { useEffect, useState } from "react"

import { Spinner } from "./Spinner"

// How long a load may take before a spinner shows up at all - on a normal connection most resolve
// well under this, and a spinner flashing for a few frames reads worse than a blank beat.
const SPINNER_DELAY_MS = 300

// The full-screen "still loading" state: a lazy page's chunk, the session check, a daily's "already
// played today?" check. Blank at first, a spinner only once it's taking a noticeable while.
export function LoadingScreen() {
  const [showSpinner, setShowSpinner] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShowSpinner(true), SPINNER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="flex min-h-page items-center justify-center bg-app-bg" aria-busy="true">
      {showSpinner && <Spinner className="h-10 w-10" />}
    </div>
  )
}
