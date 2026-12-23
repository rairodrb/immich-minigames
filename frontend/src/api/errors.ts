import axios from "axios"
import i18n from "i18next"

// Prefix of the i18n keys for the backend's stable error codes - one per code in
// backend/src/api/error_handlers.py's EXCEPTION_STATUS, plus "rate_limited" (main.py's 429 handler).
const ERROR_KEY_PREFIX = "apiErrors"

// The message to show for a failed request, in the UI's own language when possible: the backend
// sends every domain error as {"detail": "...", "code": "..."}, and `code` is what gets translated
// (`detail` is English, meant for logs). A 429 without a code (the per-email login limit) still
// maps to the rate-limit message. Falls back to `detail` for a code this frontend has no
// translation for (e.g. the backend gained one first), and to undefined - letting the caller show
// its own generic text - when there's nothing usable at all.
//
// Uses i18next's global instance directly rather than ../i18n: that module sets the instance up
// (and reads localStorage) as a side effect of being imported, and this one is plain API plumbing.
export function apiErrorMessage(err: unknown): string | undefined {
  if (!axios.isAxiosError(err)) return undefined
  const data: unknown = err.response?.data
  const body = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {}

  const code =
    typeof body.code === "string" ? body.code : err.response?.status === 429 ? "rate_limited" : null
  if (code !== null) {
    const key = `${ERROR_KEY_PREFIX}.${code}`
    if (i18n.exists(key)) return i18n.t(key)
  }
  return typeof body.detail === "string" ? body.detail : undefined
}

// The HTTP status of a failed request, when the failure was an HTTP response at all - for callers
// that branch on a specific status (e.g. the daily flow treating 409 "already played" as a state,
// not an error) rather than on the human-readable message above.
export function apiErrorStatus(err: unknown): number | undefined {
  return axios.isAxiosError(err) ? err.response?.status : undefined
}

// Why a request failed, as far as the player is concerned: the device is offline, the server
// couldn't be reached, it asked us to slow down, or it answered with an error. Picks which message
// an error screen shows.
export type FailureKind = "offline" | "unreachable" | "rate_limited" | "server"

export function failureKind(err: unknown): FailureKind {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline"
  if (axios.isAxiosError(err)) {
    if (!err.response) return "unreachable"
    if (err.response.status === 429) return "rate_limited"
  }
  return "server"
}
