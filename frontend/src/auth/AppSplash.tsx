import { useEffect, useState } from "react"

import { Spinner } from "../games/shared/Spinner"

// How long the session check may take before a spinner shows up at all - on a normal connection it
// resolves well under this, and a spinner flashing for a few frames reads worse than a blank beat.
const SPINNER_DELAY_MS = 300

// Shown while the app is still finding out who's logged in, before any route can render.
export function AppSplash() {
  const [showSpinner, setShowSpinner] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShowSpinner(true), SPINNER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="flex min-h-dvh items-center justify-center bg-app-bg">
      {showSpinner && <Spinner className="h-10 w-10" />}
    </div>
  )
}
