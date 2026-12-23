// Timeline's request/response DTOs - mirrors backend/src/api/dto/timeline.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// A card already on the board - always fully revealed. In Persons mode the id is a person's and
// `name` is set; in Pictures it is an asset's and `name` is null (same for a round's card_id/card_name).
export type TimelineCardOut = Schemas["TimelineCardOut"]

// - card_date: Redacted (null) until this round has been answered - it IS the answer.
export type TimelineRoundOut = Schemas["TimelineRoundOut"]

// slot is the insertion index into the pending round's board (list.insert(i, x) semantics) - see
// backend/src/api/dto/timeline.py's TimelinePlayRoundIn.
export type TimelinePlayRoundIn = Schemas["TimelinePlayRoundIn"]
