// Mirrors backend/src/api/dto/notifications.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type NotificationPreferences = Schemas["NotificationPreferencesOut"]

export type SubscribeIn = Schemas["SubscribeIn"]
