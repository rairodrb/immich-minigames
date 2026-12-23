import { QueryClientProvider } from "@tanstack/react-query"
import { Suspense } from "react"
import {
  Navigate,
  Outlet,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
  useLocation,
} from "react-router-dom"

import { queryClient } from "./api/queryClient"
import { AuthProvider } from "./auth/AuthProvider"
import { LoginPage } from "./auth/LoginPage"
import { RequireAuth } from "./auth/RequireAuth"
import { ResetPasswordPage } from "./auth/ResetPasswordPage"
import { SignupPage } from "./auth/SignupPage"
import { DailyGameRoute } from "./menu/DailyGameRoute"
import { GameRoute } from "./menu/GameRoute"
import { OfflineBanner } from "./games/shared/OfflineBanner"
import { lazyNamed } from "./lazyNamed"
import { MainMenu } from "./menu/MainMenu"
import { NavLayout } from "./menu/NavLayout"
import { movedPath } from "./movedGames"
import { useApplyUpdateOnNavigate } from "./pwa/useApplyUpdateOnNavigate"
import { RouteErrorBoundary, RootRouteError } from "./RouteErrorBoundary"
import { ThemeProvider } from "./theme/ThemeProvider"
import { LoadingScreen } from "./games/shared/LoadingScreen"

// Lazy-loaded: none of these are the entry path a session
// hits right after login (that's "/" and the gameplay routes below), so they don't need to be in
// the initial bundle. The Suspense boundary around <Routes> below covers all of them.
const AdminPage = lazyNamed(() => import("./admin/AdminPage"), "AdminPage")
const AdminReportsPage = lazyNamed(() => import("./admin/AdminReportsPage"), "AdminReportsPage")
const ChangePasswordPage = lazyNamed(
  () => import("./auth/ChangePasswordPage"),
  "ChangePasswordPage",
)
const EditProfilePage = lazyNamed(() => import("./auth/EditProfilePage"), "EditProfilePage")
const NotificationsPage = lazyNamed(
  () => import("./notifications/NotificationsPage"),
  "NotificationsPage",
)
const ProfilePage = lazyNamed(() => import("./auth/ProfilePage"), "ProfilePage")
const RoundsPage = lazyNamed(() => import("./games/rounds/RoundsPage"), "RoundsPage")
const SettingsPage = lazyNamed(() => import("./settings/SettingsPage"), "SettingsPage")
const DailyLeaderboardPage = lazyNamed(
  () => import("./menu/DailyLeaderboardPage"),
  "DailyLeaderboardPage",
)
const LeaderboardPage = lazyNamed(() => import("./menu/LeaderboardPage"), "LeaderboardPage")

// Everything that used to wrap <Routes>: the update-on-navigate hook, the error boundary (inside
// the router, since it resets on navigation; outside AuthProvider, so a throw in there is caught
// too), auth, and the Suspense boundary every lazy page above loads under.
function RootLayout() {
  useApplyUpdateOnNavigate()
  const { pathname, search } = useLocation()
  const moved = movedPath(pathname)
  if (moved) return <Navigate to={moved + search} replace />
  return (
    <RouteErrorBoundary>
      <OfflineBanner />
      <AuthProvider>
        <Suspense fallback={<LoadingScreen />}>
          <Outlet />
        </Suspense>
      </AuthProvider>
    </RouteErrorBoundary>
  )
}

// A data router (not <BrowserRouter>) because the mid-round "are you sure?" also has to catch the
// browser's own back button, which only useBlocker can - see GuardedBackButton.tsx.
const router = createBrowserRouter(
  createRoutesFromElements(
    <Route element={<RootLayout />} errorElement={<RootRouteError />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {/* Every other route needs a session; RequireAuth is a layout route (renders <Outlet />
          once logged in, redirects to /login otherwise) rather than wrapping each element
          individually. */}
      <Route element={<RequireAuth />}>
        <Route element={<NavLayout />}>
          <Route path="/" element={<MainMenu />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/edit" element={<EditProfilePage />} />
          <Route path="/profile/password" element={<ChangePasswordPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/:gameType/:mode/leaderboard" element={<LeaderboardPage />} />
          <Route path="/daily/:gameType/:mode/leaderboard" element={<DailyLeaderboardPage />} />
        </Route>
        <Route path="/:gameType/:mode/game/:gameId/rounds" element={<RoundsPage />} />
        <Route path="/daily/:gameType/:mode" element={<DailyGameRoute />} />
        <Route path="/:gameType/:mode" element={<GameRoute />} />
      </Route>
    </Route>,
  ),
)

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
