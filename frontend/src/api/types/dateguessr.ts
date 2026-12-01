// Dateguessr's request/response DTOs - mirrors backend/src/api/dto/dateguessr.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// - asset_ids: Main ("answer") asset first, then up to 4 decorative extras.
// - actual_date: Redacted (null) until this round has been answered.
export type DateguessrRoundOut = Schemas["DateguessrRoundOut"]

export type DateguessrPlayRoundIn = Schemas["DateguessrPlayRoundIn"]
