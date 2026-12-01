import { useEffect, useRef } from "react"
import { useLocation } from "react-router-dom"

import { applyPendingUpdate } from "./register"

// A route change is one of the moments a pending service worker update may reload the page:
// every in-app navigation happens between screens (menu, game start, leaderboards), never in the
// middle of a round, and the reload lands on the route the player was already heading to.
export function useApplyUpdateOnNavigate(): void {
  const { key } = useLocation()
  const initialKey = useRef(key)

  useEffect(() => {
    if (key === initialKey.current) return
    applyPendingUpdate()
  }, [key])
}
