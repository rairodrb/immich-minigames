import { Suspense } from "react"
import { Navigate, useParams } from "react-router-dom"

import { findCatalogMode } from "../games/catalog"
import { LoadingScreen } from "../games/shared/LoadingScreen"

// Resolves the /:gameType/:mode URL against the catalog and renders that mode's game component.
// An unknown/stale gameType+mode (typo'd URL, a mode that got removed) just bounces back to the
// menu instead of a dedicated 404 page.
export function GameRoute() {
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const catalogMode = gameType && mode ? findCatalogMode(gameType, mode) : undefined

  if (!catalogMode) return <Navigate to="/" replace />

  const Component = catalogMode.component
  return (
    // catalog.ts's component is lazy-loaded - this Suspense covers its chunk download.
    <Suspense fallback={<LoadingScreen />}>
      {/* Two modes of the same game share one component (MoreOrLess's, Immichdle's, Trivium's), so
          a key per mode gives each mode a fresh instance instead of carrying the last one's state. */}
      <Component key={`${gameType}/${mode}`} />
    </Suspense>
  )
}
