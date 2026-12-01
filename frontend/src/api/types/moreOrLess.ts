// MoreOrLess's request/response DTOs - mirrors backend/src/api/dto/more_or_less.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type MoreOrLessGuess = MoreOrLessPlayRoundIn["guess"]

// - reference_value: An asset count (personAssets/albumAssets) or an ISO-8601 birth date string
//   (personBirthDate) - see modeConfig.ts's ModeConfig.valueKind for how the UI tells them apart.
// - candidate_value: Redacted (null) until this round has been answered.
export type MoreOrLessRoundOut = Schemas["MoreOrLessRoundOut"]

// No game_type here (unlike RoundOut) - game_id already fixes a round's game/mode server-side, so
// the guess body only needs the guess itself; see backend/src/api/dto/common.py's parse_guess.
export type MoreOrLessPlayRoundIn = Schemas["MoreOrLessPlayRoundIn"]
