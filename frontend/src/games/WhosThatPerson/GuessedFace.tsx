import { personThumbnailUrl } from "../../api/games"
import { useQueuedThumbnail } from "../shared/thumbnailQueue"

// The guessed person's face, filling a face box (IncognitoPhoto.tsx's live FaceBox and
// FaceBoxReadOnly.tsx's review). Through the thumbnail queue for its retries and backoff; until
// the face arrives, or if it never does, the box just keeps whatever is behind it.
export function GuessedFace({ personId }: { personId: string }) {
  const { url } = useQueuedThumbnail(personThumbnailUrl(personId))
  if (!url) return null
  return <img src={url} alt="" className="h-full w-full object-cover" />
}
