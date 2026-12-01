// Mirrors backend/src/games/report_spec.py and backend/src/api/dto/reports.py's CreateReportIn.

import type { components } from "./schema"

type Schemas = components["schemas"]

export const ReportEntity = {
  Asset: "asset",
  Person: "person",
  Album: "album",
} as const
export type ReportEntity = (typeof ReportEntity)[keyof typeof ReportEntity]

export const ReportReason = {
  PersonBirthDate: "person_birth_date",
  PersonNameFaceMismatch: "person_name_face_mismatch",
  PersonNameSpelling: "person_name_spelling",
  AlbumCoverMismatch: "album_cover_mismatch",
  AlbumNameSpelling: "album_name_spelling",
  AssetLocation: "asset_location",
  AssetDate: "asset_date",
  AssetFaceMismatch: "asset_face_mismatch",
} as const
export type ReportReason = (typeof ReportReason)[keyof typeof ReportReason]

export type CreateReportIn = Schemas["CreateReportIn"]

// Mirrors backend/src/api/dto/reports.py's ReportContextOut - sparse, only the fields that apply
// to the entity_type the caller asked about are set.
export type ReportContextOut = Schemas["ReportContextOut"]

// Mirrors backend/src/api/dto/reports.py's AdminReportOut/AdminReportCountsOut.
// - entity_name: None when the entity no longer exists in Immich (deleted since the report was
//   filed).
export type AdminReportOut = Schemas["AdminReportOut"]

export type AdminReportCountsOut = Schemas["AdminReportCountsOut"]
