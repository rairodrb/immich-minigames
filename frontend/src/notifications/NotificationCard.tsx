import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { albumThumbnailUrl, personThumbnailUrl } from "../api/games"
import type { AppNotification } from "../api/types/notifications"
import { findCatalogGame, findCatalogMode } from "../games/catalog"
import { ImmichLink } from "../games/shared/ImmichLink"
import { PersonAvatar } from "../games/shared/PersonAvatar"

function Row({
  thumbnail,
  name,
  detail,
  action,
}: {
  thumbnail?: string
  name: string
  detail: string
  action?: ReactNode
}) {
  return (
    <li className="flex items-center gap-3">
      {thumbnail && <PersonAvatar src={thumbnail} alt="" />}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{name}</p>
        <p className="text-sm text-muted">{detail}</p>
      </div>
      {action}
    </li>
  )
}

function modeName(t: TFunction, gameType: string, mode: string): string {
  const game = findCatalogGame(gameType)
  const catalogMode = findCatalogMode(gameType, mode)
  // Still readable for a game or mode that no longer exists.
  if (!game || !catalogMode) return `${gameType} · ${mode}`
  return `${t(game.gameTitleKey)} · ${t(catalogMode.modeTitleKey)}`
}

interface Content {
  title: string
  text?: string
  rows?: ReactNode
  // Whether what it says is something to go and play.
  playable?: boolean
}

// The full detail of what the push could only summarize.
function contentOf(t: TFunction, notification: AppNotification): Content | null {
  switch (notification.kind) {
    case "daily_available":
      return {
        title: t("notifications.dailyAvailable.title"),
        text: t("notifications.dailyAvailable.text"),
        playable: true,
      }
    case "daily_reminder":
      if (notification.streaks.length === 0) {
        return {
          title: t("notifications.dailyReminder.title"),
          text: t("notifications.dailyReminder.text"),
          playable: true,
        }
      }
      return {
        title: t("notifications.streakAtRisk.title"),
        text: t("notifications.streakAtRisk.text"),
        rows: notification.streaks.map(({ game_type, mode, streak }) => (
          <Row
            key={`${game_type}/${mode}`}
            name={modeName(t, game_type, mode)}
            detail={`🔥 ${t("daily.streak", { count: streak })}`}
          />
        )),
        playable: true,
      }
    case "birthdays":
      return {
        title: t("notifications.birthdays.title"),
        rows: notification.people.map(({ person_id, name, age }) => (
          <Row
            key={person_id}
            thumbnail={personThumbnailUrl(person_id)}
            name={name}
            detail={t("notifications.birthdays.age", { count: age })}
            action={<ImmichLink kind="person" id={person_id} className="flex-none" />}
          />
        )),
      }
    case "album_anniversary":
      return {
        title: t("notifications.albumAnniversary.title"),
        rows: notification.albums.map(({ album_id, name, years_ago }) => (
          <Row
            key={album_id}
            thumbnail={albumThumbnailUrl(album_id, "thumbnail")}
            name={name}
            detail={t("notifications.albumAnniversary.years", { count: years_ago })}
            action={<ImmichLink kind="album" id={album_id} className="flex-none" />}
          />
        )),
      }
    default:
      // A kind newer than this cached version of the app.
      return null
  }
}

export function NotificationCard({
  notification,
  highlighted,
}: {
  notification: AppNotification
  // The one whose push was tapped.
  highlighted: boolean
}) {
  const { t, i18n } = useTranslation()
  const content = contentOf(t, notification)
  if (!content) return null

  return (
    <li
      id={notification.id}
      className={`rounded-2xl border bg-surface p-5 ${highlighted ? "border-primary ring-1 ring-primary" : "border-line"}`}
    >
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 font-bold text-ink">{content.title}</h2>
        {!notification.read && (
          <span className="flex-none rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
            {t("notifications.new")}
          </span>
        )}
      </div>
      <time dateTime={notification.created_at} className="text-xs text-faint">
        {new Date(notification.created_at).toLocaleString(i18n.language, {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
      {content.text && <p className="mt-2 text-sm text-body">{content.text}</p>}
      {content.rows && <ul className="mt-3 flex flex-col gap-3">{content.rows}</ul>}
      {content.playable && (
        <Link to="/" className="mt-3 inline-block text-sm font-semibold text-primary underline">
          {t("notifications.play")}
        </Link>
      )}
    </li>
  )
}
