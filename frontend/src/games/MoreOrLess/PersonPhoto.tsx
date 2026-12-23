import { useQueuedThumbnail } from "../shared/thumbnailQueue"

const placeholderStyle = {
  backgroundImage:
    "repeating-linear-gradient(135deg, var(--color-placeholder-a), var(--color-placeholder-a) 10px, var(--color-placeholder-b) 10px, var(--color-placeholder-b) 20px)",
}

// Square on every breakpoint (a rectangular crop cuts off faces). On mobile, photo has fixed
// h-24 to prevent layout shift when switching between guess buttons and count badge. Desktop keeps
// its fixed 300x300 sizing (`w-full`).
const sizingClass =
  "aspect-square h-24 w-24 rounded-[14px] md:h-auto md:w-full md:max-h-none md:flex-none md:rounded-2xl"

// Through the thumbnail queue rather than a bare <img src>: one 429 or a stalled request would
// otherwise leave the card without its photo for the whole round, with no retry.
export function PersonPhoto({ src, alt }: { src: string; alt: string }) {
  const { url, failed } = useQueuedThumbnail(src)

  if (!url || failed) {
    return <div className={sizingClass} style={placeholderStyle} />
  }

  return <img src={url} alt={alt} className={`${sizingClass} object-cover`} />
}
