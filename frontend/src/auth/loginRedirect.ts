import type { Location } from "react-router-dom"

// Router state RequireAuth.tsx attaches to its redirect to /login, so LoginPage can send the
// player back where they were once they're in.
export interface LoginRedirectState {
  from: Location
}

// Where to go after a successful login: the page that redirected here (path, query string and
// hash), or the main menu. History state can hold anything - a stale entry from an older build,
// or something another script pushed - so it's checked rather than trusted, and only an in-app
// path is ever followed.
export function loginRedirectTarget(state: unknown): string {
  const from = (state as Partial<LoginRedirectState> | null)?.from
  if (!from || typeof from.pathname !== "string" || !from.pathname.startsWith("/")) return "/"
  if (from.pathname.startsWith("//") || from.pathname === "/login") return "/"
  const search = typeof from.search === "string" ? from.search : ""
  const hash = typeof from.hash === "string" ? from.hash : ""
  return `${from.pathname}${search}${hash}`
}
