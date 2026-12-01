// Geoguessr's request/response DTOs - mirrors backend/src/api/dto/geoguessr.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// - asset_ids: Main ("answer") asset first, then up to 4 decorative extras.
// - actual_latitude: Redacted (null) until this round has been answered.
export type GeoguessrRoundOut = Schemas["GeoguessrRoundOut"]

export type GeoguessrPlayRoundIn = Schemas["GeoguessrPlayRoundIn"]
