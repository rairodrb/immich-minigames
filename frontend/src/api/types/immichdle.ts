// Immichdle's request/response DTOs - mirrors backend/src/api/dto/immichdle.py. Both modes carry
// a `mode` field (not just `game_type`) - api/types/common.ts's RoundOut union needs it to
// disambiguate the two Immichdle round shapes, which otherwise share the same game_type.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type AgeComparison = ImmichdleCluesOut["age"]
export type CountComparison = ImmichdleCluesOut["asset_count"]
export type DateComparison = ImmichdleCluesOut["first_appearance"]

// - age_close: Magnitude buckets (< 1 year vs >= 1 year off), not exact diffs - see
//   backend/src/games/ immichdle/persondle.py's PersonClues docstring for why the exact gap is
//   never exposed. null whenever the underlying comparison has no meaningful magnitude
//   ("same"/"equal"/"unknown").
// - age_both_unknown: Only meaningful when age/first_appearance is "unknown" - disambiguates
//   "neither person has a date" (green) from "only the target's is missing" (amber, since the
//   guess's own date, when known, is already visible via guess_birth_date/guess_first_asset_date
//   below).
export type ImmichdleCluesOut = Schemas["ImmichdleCluesOut"]

// - guess_person_id: Redacted (null) until this round has been answered. The target itself is never
//   in a round's output at all - see GameOut.reveal/PersondleRevealOut below.
export type ImmichdleRoundOut = Schemas["ImmichdleRoundOut"]

export type ImmichdlePlayRoundIn = Schemas["ImmichdlePlayRoundIn"]

// The mystery person, revealed once a Persondle game is finished - see common.ts's
// GameOut.reveal. Absent for every other game/mode and for a Persondle game still in progress,
// where revealing it would be a straight cheat.
export type PersondleRevealOut = Schemas["PersondleRevealOut"]

export type DominantFaceComparison = NonNullable<AlbumdleCluesOut["dominant_face_comparison"]>

// - dominant_face_person_id: The GUESS's own dominant face (not the target's - that stays secret
//   until the game ends) - rendered regardless of dominant_face_comparison, same as
//   guess_birth_date is shown alongside the age clue above.
// - dominant_face_comparison: null only when the GUESS has no named face at all - distinct from
//   "has one, but it's absent from the target" (miss).
export type AlbumdleCluesOut = Schemas["AlbumdleCluesOut"]

// - guess_album_id: Redacted (null) until this round has been answered. The target itself is never
//   in a round's output at all - see GameOut.reveal/AlbumdleRevealOut below.
export type AlbumdleRoundOut = Schemas["AlbumdleRoundOut"]

export type AlbumdlePlayRoundIn = Schemas["AlbumdlePlayRoundIn"]

// The mystery album, revealed once an Albumdle game is finished - same rationale/redaction
// condition as PersondleRevealOut above, see common.ts's GameOut.reveal.
export type AlbumdleRevealOut = Schemas["AlbumdleRevealOut"]
