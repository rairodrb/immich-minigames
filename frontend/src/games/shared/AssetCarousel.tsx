import { useEffect, useEffectEvent } from "react"
import { useTranslation } from "react-i18next"

import { assetThumbnailUrl } from "../../api/games"
import { AssetPhoto } from "./AssetPhoto"
import { prefetchImage } from "./imageLoading"
import { ChevronLeftIcon, ChevronRightIcon } from "./icons"

// Round-scoped photo browser: however many extra photos the round carries (each game caps this
// itself, e.g. games/guessr/game.py's MAX_EXTRA_ASSETS), main
// "answer" asset first. Purely for the player to look around - it never affects the guess or the
// score. Controlled (index/onIndexChange), not internal state - a caller whose "Ver en Immich"/
// "Reportar" menu needs to know which photo is currently shown (GeoguessrRounds.tsx/
// DateguessrRounds.tsx) would otherwise have no way to find out; a callback bolted on top of an
// internal useState would just be two sources of truth for the same index. Every caller owns a
// `useState(0)` and resets it itself on a new round.
export function AssetCarousel({
  assetIds,
  alt,
  index,
  onIndexChange,
}: {
  assetIds: string[]
  alt: string
  index: number
  onIndexChange: (index: number) => void
}) {
  const { t } = useTranslation()

  const showArrows = assetIds.length > 1
  const isFirst = index === 0
  const isLast = index === assetIds.length - 1
  const goPrev = () => {
    if (!isFirst) onIndexChange(index - 1)
  }
  const goNext = () => {
    if (!isLast) onIndexChange(index + 1)
  }

  // Left/right arrow keys, from anywhere on the page. A focused control with its own use for them
  // (Dateguessr's ruler, the map) calls preventDefault and keeps them; with a modifier they're
  // browser shortcuts (Alt+Left goes back).
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    if (e.target instanceof Element && e.target.closest("input, textarea, select")) return
    if (document.querySelector("dialog[open]")) return
    if (e.key === "ArrowLeft") goPrev()
    else goNext()
  })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKeyDown(e)
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [])

  // Warms the browser's HTTP cache for every other photo in the round while the player looks at
  // index 0 (this component always mounts with a fresh `key={round.id}`, so index really is 0 at
  // this point) - by the time they flip to it, AssetPhoto's own <img> load resolves instantly
  // instead of showing a spinner. Index 0 itself is deliberately skipped: its own AssetPhoto
  // already requests it directly, and prefetching it too would just race that request for the
  // same resource. Runs once per round, not on every arrow click - assetIds is the only dependency.
  useEffect(() => {
    assetIds.forEach((assetId, i) => {
      if (i === 0) return
      prefetchImage(assetThumbnailUrl(assetId))
    })
  }, [assetIds])

  const assetId = assetIds[index]

  return (
    <div className="relative h-full w-full">
      {assetId && (
        <AssetPhoto
          key={assetId}
          src={assetThumbnailUrl(assetId)}
          alt={alt}
          onSwipe={(direction) => (direction === "next" ? goNext() : goPrev())}
        />
      )}
      {showArrows && (
        <>
          <button
            onClick={goPrev}
            disabled={isFirst}
            aria-label={t("common.previousPhoto")}
            className="absolute top-1/2 edge-left z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-surface"
          >
            <ChevronLeftIcon />
          </button>
          <button
            onClick={goNext}
            disabled={isLast}
            aria-label={t("common.nextPhoto")}
            className="absolute top-1/2 edge-right z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-surface"
          >
            <ChevronRightIcon />
          </button>
        </>
      )}
    </div>
  )
}
