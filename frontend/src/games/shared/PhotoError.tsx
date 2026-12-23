import { useTranslation } from "react-i18next"

import { Button } from "./Button"
import { BrokenImageIcon } from "./icons"

// Same diagonal-stripe fill every failed-image placeholder in the app uses (PersonAvatar.tsx,
// MoreOrLess/PersonPhoto.tsx) - this is the fullscreen/card-sized member of that family, the one
// big enough to also offer a way out.
const placeholderStyle = {
  backgroundImage:
    "repeating-linear-gradient(135deg, var(--color-placeholder-a), var(--color-placeholder-a) 10px, var(--color-placeholder-b) 10px, var(--color-placeholder-b) 20px)",
}

// Shown once a photo has spent its whole retry budget (see imageLoading.ts / thumbnailQueue.ts).
// Deliberately only used on surfaces big enough to hold a button: a 40px avatar keeps the plain
// striped placeholder, since its photo never blocks play and a control there would be untappable.
//
// `compact` drops the message and shrinks the button for the Timeline track's small cards, which
// are ~112px wide.
export function PhotoError({
  onRetry,
  compact = false,
}: {
  onRetry: () => void
  compact?: boolean
}) {
  const { t } = useTranslation()

  return (
    <div className="absolute inset-0 flex items-center justify-center p-2" style={placeholderStyle}>
      {/* Own surface behind the content - the stripes underneath make text and a button border
          hard to read on their own, in either theme. */}
      <div className="flex max-w-full flex-col items-center gap-2 rounded-2xl bg-surface/95 px-4 py-3 text-center shadow-card">
        <BrokenImageIcon size={28} strokeWidth={2} className="text-muted" />
        {!compact && <p className="text-sm font-semibold text-body">{t("common.photoFailed")}</p>}
        <Button
          variant="secondary"
          className={compact ? "px-3 py-1 text-xs" : "px-5 py-2"}
          onClick={onRetry}
        >
          {t("common.error.retry")}
        </Button>
      </div>
    </div>
  )
}
