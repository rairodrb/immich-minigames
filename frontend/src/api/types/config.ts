// Rounds review config - mirrors backend/src/api/dto/config.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// - push_public_key: null when Web Push isn't configured (backend VAPID_* unset) - the frontend
//   hides the whole notifications section of settings in that case.
export type ConfigOut = Schemas["ConfigOut"]
