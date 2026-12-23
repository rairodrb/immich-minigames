import { apiErrorStatus } from "../api/errors"

// Whether a failed GET /auth/me means "nobody is logged in" rather than "couldn't ask". Any HTTP
// answer below 500 is the server speaking (401: no or expired session); no answer at all (backend
// restarting, offline PWA) or a 5xx (e.g. a proxy's 502 while the backend is down) says nothing
// about the session - the cookie may well still be valid, so it mustn't send the player to /login.
export function isNoSessionError(err: unknown): boolean {
  const status = apiErrorStatus(err)
  return status !== undefined && status < 500
}
