import { useQuery } from "@tanstack/react-query"
import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { useLocation } from "react-router-dom"

import { apiErrorMessage } from "../api/errors"
import { listNotifications, markNotificationsRead } from "../api/notifications"
import { queryKeys, setQueryDataNow } from "../api/queryClient"
import type { UnreadNotifications } from "../api/types/notifications"
import { AppHeader } from "../menu/AppHeader"
import { NotificationCard } from "./NotificationCard"

// Everything this account was notified of lately. Tapping a push lands here, with that
// notification's id as the URL's fragment.
//
// Opening the page is what marks them as read; the list already loaded keeps its "new" marks, so
// they stay visible for this visit.
export function NotificationsPage() {
  const { t } = useTranslation()
  const { hash } = useLocation()
  const {
    data: notifications,
    error,
    refetch,
  } = useQuery({ queryKey: queryKeys.notifications, queryFn: listNotifications })
  const targetId = hash.slice(1)

  const hasUnread = notifications?.some((n) => !n.read) ?? false
  useEffect(() => {
    if (!hasUnread) return
    markNotificationsRead().then(
      () =>
        setQueryDataNow<UnreadNotifications>(queryKeys.unreadNotifications, () => ({ count: 0 })),
      // Nothing to tell the user: they stay unread and the next visit tries again.
      () => {},
    )
  }, [hasUnread])

  // The browser only follows a fragment to what's there on load, and the list comes later.
  const targetLoaded = notifications?.some((n) => n.id === targetId) ?? false
  useEffect(() => {
    if (targetLoaded) document.getElementById(targetId)?.scrollIntoView({ block: "center" })
  }, [targetLoaded, targetId])

  return (
    <div className="min-h-page bg-app-bg">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        <h1 className="text-2xl font-bold text-ink">{t("notifications.title")}</h1>
        {notifications ? (
          notifications.length > 0 ? (
            <ul className="mt-6 flex flex-col gap-3">
              {notifications.map((notification) => (
                <NotificationCard
                  key={notification.id}
                  notification={notification}
                  highlighted={notification.id === targetId}
                />
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-body">{t("notifications.empty")}</p>
          )
        ) : error ? (
          <div className="mt-6 text-sm text-body">
            <p>{apiErrorMessage(error) ?? t("common.error.message")}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-2 font-semibold text-primary underline"
            >
              {t("common.error.retry")}
            </button>
          </div>
        ) : (
          <div className="mt-6 flex animate-pulse flex-col gap-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-line-soft" />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
