// Who'sThatPerson's request/response DTOs - mirrors backend/src/api/dto/whos_that_person.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// Bounding box + image size are in the resolution the face detection ran on, never redacted (needed
// to draw the box regardless of whether the round's been answered) - see backend/src/domain/face.py.
// person_id/person_name/correct are redacted (null) until this round has been answered.
// - guess_person_id: What the player guessed, frozen at guess time. guess_person_name is null if
//   that person no longer exists in Immich.
export type HiddenFaceOut = Schemas["HiddenFaceOut"]

// - correct: Whether every hidden face in the round was guessed correctly - null until answered.
// - score_delta: Redacted (null) until this round has been answered.
export type WhosThatPersonRoundOut = Schemas["WhosThatPersonRoundOut"]

// face_id -> guessed person_id, one entry per hidden face in the round - see
// backend/src/api/dto/whos_that_person.py's WhosThatPersonPlayRoundIn.
export type WhosThatPersonPlayRoundIn = Schemas["WhosThatPersonPlayRoundIn"]
