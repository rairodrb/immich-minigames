import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"

import { personThumbnailUrl } from "../api/games"
import { useAuth } from "../auth/useAuth"
import { useQueuedThumbnail } from "../games/shared/thumbnailQueue"

function UserIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </svg>
  )
}

// Cosmetic skin - same thumbnail-queue convention as games/shared/PersonAvatar.tsx (retries
// with backoff instead of giving up on the first error), just sized to fill this button's existing
// circle instead of that component's own fixed h-10/md:h-14 sizing. Empty while loading rather
// than flashing the generic icon first.
function SkinAvatar({ personId }: { personId: string }) {
  const { url, failed } = useQueuedThumbnail(personThumbnailUrl(personId))
  if (failed) return <UserIcon />
  if (!url) return null
  return <img src={url} alt="" className="h-full w-full rounded-full object-cover" />
}

// Replaces AppHeader's old inline "Log in"/username link with a circular trigger that opens a
// popover holding the account-adjacent nav links (profile, settings, admin panel) - language/theme
// moved out to their own settings page (roadmap #g), reached via the "Settings" row here rather
// than living inline in this popover.
export function UserMenu() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const location = useLocation()

  useEffect(() => {
    if (!open) return
    function handlePointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  // Closes the popover on any route change (the profile/login row navigates via <Link>).
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  // RequireAuth (App.tsx) already guarantees a session before AppHeader (this
  // trigger's only caller) ever mounts; this is just a TypeScript narrowing helper (user: User |
  // null), not reachable at runtime. The trigger no longer has an anonymous state to render at all
  // - login/logged-out are the same "not here" case RequireAuth already redirects away from.
  if (!user) return null

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("userMenu.trigger")}
        aria-expanded={open}
        className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint"
      >
        {user.skin_person_id ? (
          <SkinAvatar key={user.skin_person_id} personId={user.skin_person_id} />
        ) : (
          <UserIcon />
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
