import { Navigate, Outlet, useLocation } from "react-router-dom"

import { useAuth } from "./useAuth"
import type { LoginRedirectState } from "./loginRedirect"
import { LoadingScreen } from "../games/shared/LoadingScreen"

// The single centralized route guard, replacing every page's own
// `if (!loading && !user) return <Navigate to="/login" replace />` (see App.tsx, a layout route
// wrapping everything except /login, /signup, /reset-password). It's also the only place that
// redirects to /login at all - a session dying mid-use (AuthProvider.tsx's 401 interceptor) just
// sets `user` to null and lands here - so this is where "where to go back to after logging in" is
// recorded, as router state LoginPage reads back (see loginRedirect.ts).
export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <LoadingScreen />
  if (!user) {
    const state: LoginRedirectState = { from: location }
    return <Navigate to="/login" replace state={state} />
  }
  return <Outlet />
}
