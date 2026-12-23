// Main menu personal-best badge (see menu/ModeCard.tsx) - mirrors backend/src/
// api/dto/records.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type GameRecordOut = Schemas["GameRecordOut"]

export type GameRecordsOut = Schemas["GameRecordsOut"]
