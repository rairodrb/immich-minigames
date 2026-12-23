// Admin-editable game/daily settings and invites - mirrors backend/src/api/dto/admin.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

// `key` names match services/game_settings.py's
// SettingSpec keys (e.g. "decay_km", "total_rounds") - see admin/AdminGameRow.tsx for how they're
// labeled.
export type GameSettingOut = Schemas["GameSettingOut"]

export type GameSettingsOut = Schemas["GameSettingsOut"]

// - enabled: The "Activar juego diario" checkbox.
export type DailySettingsOut = Schemas["DailySettingsOut"]

export type UpdateDailySettingsIn = Schemas["UpdateDailySettingsIn"]

export type InviteStatus = InviteOut["status"]

export type InviteOut = Schemas["InviteOut"]

// - token: The only time the plain token is ever available - shown once via ShareModal, see
//   admin/AdminInvitesSection.tsx.
export type CreateInviteOut = Schemas["CreateInviteOut"]

// Embedding cache worker (backend/src/api/admin_workers_api.py) - recomputes Persondle's
// face-similarity cache and Albumdle's similarity cache in the background.

export type EmbeddingEntity = EmbeddingJobOut["entity"]
export type EmbeddingScope = EmbeddingJobOut["scope"]
export type EmbeddingJobStatus = EmbeddingJobOut["status"]

export type EmbeddingCoverageOut = Schemas["EmbeddingCoverageOut"]

export type EmbeddingJobOut = Schemas["EmbeddingJobOut"]

// - job: The running job, or the last finished one, or null if nothing has ever run this process.
export type EmbeddingWorkersStatusOut = Schemas["EmbeddingWorkersStatusOut"]

export type StartEmbeddingJobIn = Schemas["StartEmbeddingJobIn"]
