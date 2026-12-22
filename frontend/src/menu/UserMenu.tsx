import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"

import { personThumbnailUrl } from "../api/games"
import { useAuth } from "../auth/useAuth"
import { useQueuedThumbnail } from "../games/shared/thumbnailQueue"
import { useDismissable } from "../games/shared/useDismissable"
import { UserIcon } from "../games/shared/icons"

// Cosmetic skin - same thumbnail-queue convention as games/shared/PersonAvatar.tsx (retries
// with backoff instead of giving up on the first error), just sized to fill this button's existing
// circle instead of that component's own fixed h-10/md:h-14 sizing. Empty while loading rather
// than flashing the generic icon first.
function SkinAvatar({ personId }: { personId: string }) {
  const { url, failed } = useQueuedThumbnail(personThumbnailUrl(personId))
  if (failed) return <UserIcon size={20} />
  if (!url) return null
  return <img src={url} alt="" className="h-full w-full rounded-full object-cover" />
}

// AppHeader's circular account trigger, opening a popover with the account-adjacent nav links
// (profile, settings, admin panel). Language/theme live on their own settings page, reached via the
// "Settings" row here rather than inline in this popover.
export function UserMenu() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  // The path the popover was opened on, null while closed: any route change (the rows navigate via
  // <Link>) closes it with no effect needed.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const rootRef = useRef<HTMLDivElement>(null)

  useDismissable(open, rootRef, () => setOpenOn(null))

  // RequireAuth (App.tsx) already guarantees a session before AppHeader (this
  // trigger's only caller) ever mounts; this is just a TypeScript narrowing helper (user: User |
  // null), not reachable at runtime. The trigger no longer has an anonymous state to render at all
  // - login/logged-out are the same "not here" case RequireAuth already redirects away from.
  if (!user) return null

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpenOn(open ? null : pathname)}
        aria-label={t("userMenu.trigger")}
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint"
      >
        {user.skin_person_id ? (
          <SkinAvatar key={user.skin_person_id} personId={user.skin_person_id} />
        ) : (
          <UserIcon size={20} />
        )}
      </button>

      {open && (
        <div className="absolute top-[calc(100%+8px)] right-0 z-40 w-64 rounded-2xl border border-line bg-surface p-2 shadow-card">
          <Link
            to="/profile"
            className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-body hover:bg-hover-tint"
          >
            {user.username}
          </Link>
          <Link
            to="/settings"
            className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-body hover:bg-hover-tint"
          >
            {t("userMenu.settings")}
          </Link>
          {user.is_admin && (
            <Link
              to="/admin"
              className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-body hover:bg-hover-tint"
            >
              {t("userMenu.adminPanel")}
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
