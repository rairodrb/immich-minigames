import { personThumbnailUrl } from "../../api/games"
import { PhotoError } from "../shared/PhotoError"
import { Spinner } from "../shared/Spinner"
import { useQueuedThumbnail } from "../shared/thumbnailQueue"

// A person shown large with their name underneath - what a photo is to the Pictures mode. Capped in
// size, unlike a photo: Immich's face crops are only ~250px, and would blur filling the screen.
export function PersonFace({
  id,
  name,
  nameClassName = "text-ink",
}: {
  id: string
  name: string
  nameClassName?: string
}) {
  const { url, failed, retry } = useQueuedThumbnail(personThumbnailUrl(id))

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 p-6">
      <div className="relative size-[min(70vw,45dvh,22rem)] flex-none overflow-hidden rounded-2xl bg-surface shadow-card">
        {failed ? (
          // Its own click must not reach whatever the face sits in (a modal that a tap closes).
          <div role="presentation" onClick={(e) => e.stopPropagation()}>
            <PhotoError onRetry={retry} />
          </div>
        ) : url ? (
          <img src={url} alt="" draggable={false} className="size-full object-cover select-none" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner className="h-8 w-8" />
          </div>
        )}
      </div>
      <p
        className={`max-w-full text-center text-2xl font-bold text-balance break-words md:text-3xl ${nameClassName}`}
      >
        {name}
      </p>
    </div>
  )
}
