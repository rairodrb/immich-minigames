// Mirrors backend/src/api/dto/notifications.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type NotificationPreferences = Schemas["NotificationPreferencesOut"]

export type AppNotification =
  | Schemas["DailyAvailableNotificationOut"]
  | Schemas["DailyReminderNotificationOut"]
  | Schemas["BirthdaysNotificationOut"]
  | Schemas["AlbumAnniversaryNotificationOut"]

export type UnreadNotifications = Schemas["UnreadNotificationsOut"]

export type SubscribeIn = Schemas["SubscribeIn"]
