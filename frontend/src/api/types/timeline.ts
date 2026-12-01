// Timeline's request/response DTOs - mirrors backend/src/api/dto/timeline.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// A card already on the board - always fully revealed.
export type TimelineCardOut = Schemas["TimelineCardOut"]

// - card_date: Redacted (null) until this round has been answered - it IS the answer.
export type TimelineRoundOut = Schemas["TimelineRoundOut"]

// slot is the insertion index into the pending round's board (list.insert(i, x) semantics) - see
// backend/src/api/dto/timeline.py's TimelinePlayRoundIn.
export type TimelinePlayRoundIn = Schemas["TimelinePlayRoundIn"]
