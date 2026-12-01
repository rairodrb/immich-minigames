import { personThumbnailUrl } from "../api/games"
import { useQueuedThumbnail } from "../games/shared/thumbnailQueue"

// Same thumbnail-queue convention as menu/UserMenu.tsx's SkinAvatar / games/shared/
// PersonAvatar.tsx (retries with backoff instead of giving up on the first error), just sized as
// a page hero avatar instead of a small circle. Shared by ProfilePage.tsx (read-only) and
// EditProfilePage.tsx (live preview while picking a skin).
export function ProfileAvatar({ personId }: { personId: string }) {
  const { url, failed } = useQueuedThumbnail(personThumbnailUrl(personId))
  if (failed) return <ProfileAvatarPlaceholder />
  // Same footprint while loading, so the page doesn't jump when the photo lands.
  if (!url) return <div className="h-24 w-24 rounded-full" />
  return <img src={url} alt="" className="h-24 w-24 rounded-full object-cover shadow-card" />
}

export function ProfileAvatarPlaceholder() {
  return <div className="h-24 w-24 rounded-full border border-dashed border-line-strong" />
}
