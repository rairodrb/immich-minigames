// Guessr's request/response DTOs - mirrors backend/src/api/dto/guessr.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// Every mode:
// - asset_ids: Main ("answer") asset first, then up to 4 decorative extras.
// - actual_*: Redacted (null) until this round has been answered.
export type GeoguessrRoundOut = Schemas["GeoguessrRoundOut"]
export type DateguessrRoundOut = Schemas["DateguessrRoundOut"]
export type FullguessrRoundOut = Schemas["FullguessrRoundOut"]
export type GuessrRoundOut = GeoguessrRoundOut | DateguessrRoundOut | FullguessrRoundOut

export type GeoguessrPlayRoundIn = Schemas["GeoguessrPlayRoundIn"]
export type DateguessrPlayRoundIn = Schemas["DateguessrPlayRoundIn"]
export type FullguessrPlayRoundIn = Schemas["FullguessrPlayRoundIn"]
