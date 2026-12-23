import { useQuery } from "@tanstack/react-query"
import { Suspense } from "react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, Outlet, useLocation } from "react-router-dom"

import { usePushConfigured } from "../api/config"
import { getDailyStatus } from "../api/daily"
import { personThumbnailUrl } from "../api/games"
import { getUnreadNotifications } from "../api/notifications"
import { queryKeys } from "../api/queryClient"
import { useAuth } from "../auth/useAuth"
import { BellIcon, GamepadIcon, TrophyIcon, UserIcon } from "../games/shared/icons"
import { LoadingScreen } from "../games/shared/LoadingScreen"
import { useQueuedThumbnail } from "../games/shared/thumbnailQueue"
import { defaultLeaderboardHref, navSectionFor } from "./navItems"
import type { NavSection } from "./navItems"

const ICON_SIZE = 24

// The account's skin as the Profile entry's icon - the generic one while there's none to show.
function SkinIcon({ personId }: { personId: string }) {
  const { url } = useQueuedThumbnail(personThumbnailUrl(personId))
  if (!url) return <UserIcon size={ICON_SIZE} strokeWidth={2} />
  return <img src={url} alt="" className="h-6 w-6 rounded-full object-cover" />
}

function NotificationsIcon({ unread }: { unread: number }) {
  const { t } = useTranslation()
  return (
    <span className="relative flex-none">
      <BellIcon size={ICON_SIZE} strokeWidth={2} />
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-2 min-w-4.5 rounded-full bg-danger px-1 text-center text-[11px] leading-4.5 font-bold text-white">
          <span aria-hidden="true">{unread > 9 ? "9+" : unread}</span>
          <span className="sr-only">{t("notifications.unread", { count: unread })}</span>
        </span>
      )}
    </span>
  )
}

interface NavItem {
  section: NavSection
  to: string
  label: string
  icon: ReactNode
}

// The app's main navigation around every page that isn't a game: a bar at the bottom on phones, a
// rail/sidebar on the left from `md:` up, like Immich's own. Games (and their start/finished/review
// screens) sit outside this layout, since they use the whole screen and float controls at its edges.
//
// Its size lives in index.css's nav-shell. Two separate <nav>s because the order differs (Games goes
// towards the middle of the bar, first in the sidebar); only one is ever displayed.
export function NavLayout() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { data: dailyStatus } = useQuery({
    queryKey: queryKeys.dailyStatus,
    queryFn: getDailyStatus,
  })
  const pushConfigured = usePushConfigured()
  const { data: unread } = useQuery({
    queryKey: queryKeys.unreadNotifications,
    queryFn: getUnreadNotifications,
    enabled: pushConfigured,
    // They arrive while the app sits in the background, so coming back to it is when to look.
    refetchOnWindowFocus: true,
  })
  const active = navSectionFor(pathname)

  const games: NavItem = {
    section: "games",
    to: "/",
    label: t("nav.games"),
    icon: <GamepadIcon size={ICON_SIZE} strokeWidth={2} />,
  }
  const leaderboard: NavItem = {
    section: "leaderboard",
    to: defaultLeaderboardHref(dailyStatus),
    label: t("leaderboard.title"),
    icon: <TrophyIcon size={ICON_SIZE} strokeWidth={2} />,
  }
  // No entry on a server that can't send any.
  const notifications: NavItem[] = pushConfigured
    ? [
        {
          section: "notifications",
          to: "/notifications",
          label: t("notifications.title"),
          icon: <NotificationsIcon unread={unread?.count ?? 0} />,
        },
      ]
    : []
  const profile: NavItem = {
    section: "profile",
    to: "/profile",
    label: t("auth.profile.title"),
    icon: user?.skin_person_id ? (
      <SkinIcon key={user.skin_person_id} personId={user.skin_person_id} />
    ) : (
      <UserIcon size={ICON_SIZE} strokeWidth={2} />
    ),
  }

  return (
    <div className="nav-shell bg-app-bg">
      <nav
        aria-label={t("nav.label")}
        className="fixed inset-y-0 left-0 z-20 hidden w-[calc(var(--nav-left)_+_env(safe-area-inset-left))] flex-col gap-1 overflow-y-auto border-r border-line bg-surface pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] md:flex"
      >
        <Link to="/" className="mb-3 flex h-16 flex-none items-center justify-center gap-2 lg:px-5">
          <img src="/logo.svg" alt={t("appHeader.title")} className="h-11 w-11 flex-none" />
          <span
            aria-hidden="true"
            className="hidden text-lg leading-tight font-bold text-ink lg:inline"
          >
            {t("appHeader.title")}
          </span>
        </Link>
        {[games, leaderboard, ...notifications, profile].map((item) => (
          <Link
            key={item.section}
            to={item.to}
            aria-current={item.section === active ? "page" : undefined}
            className={`mx-2 flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] font-semibold transition-colors lg:mx-3 lg:flex-row lg:gap-4 lg:rounded-full lg:px-5 lg:py-3 lg:text-[15px] ${
              item.section === active
                ? "bg-primary/10 text-primary"
                : "text-body hover:bg-hover-tint"
            }`}
          >
            {item.icon}
            <span className="max-w-full truncate">{item.label}</span>
          </Link>
        ))}
      </nav>

      <Suspense fallback={<LoadingScreen />}>
        <Outlet />
      </Suspense>

      <nav
        aria-label={t("nav.label")}
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {[leaderboard, games, ...notifications, profile].map((item) => (
          <Link
            key={item.section}
            to={item.to}
            aria-current={item.section === active ? "page" : undefined}
            className={`flex h-[calc(var(--nav-bottom)_-_1px)] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold focus-visible:outline-offset-[-2px] ${
              item.section === active ? "text-primary" : "text-muted"
            }`}
          >
            {item.icon}
            <span className="max-w-full truncate px-1">{item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
