import { QueryClientProvider } from "@tanstack/react-query"
import { Suspense } from "react"
import { BrowserRouter, Route, Routes } from "react-router-dom"

import { queryClient } from "./api/queryClient"
import { AuthProvider } from "./auth/AuthProvider"
import { LoginPage } from "./auth/LoginPage"
import { RequireAuth } from "./auth/RequireAuth"
import { ResetPasswordPage } from "./auth/ResetPasswordPage"
import { SignupPage } from "./auth/SignupPage"
import { DailyGameRoute } from "./menu/DailyGameRoute"
import { GameRoute } from "./menu/GameRoute"
import { lazyNamed } from "./lazyNamed"
import { MainMenu } from "./menu/MainMenu"
import { useApplyUpdateOnNavigate } from "./pwa/useApplyUpdateOnNavigate"
import { RouteErrorBoundary } from "./RouteErrorBoundary"
import { ThemeProvider } from "./theme/ThemeProvider"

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
const ProfilePage = lazyNamed(() => import("./auth/ProfilePage"), "ProfilePage")
const RoundsPage = lazyNamed(() => import("./games/rounds/RoundsPage"), "RoundsPage")
const SettingsPage = lazyNamed(() => import("./settings/SettingsPage"), "SettingsPage")
const DailyLeaderboardPage = lazyNamed(
  () => import("./menu/DailyLeaderboardPage"),
  "DailyLeaderboardPage",
)
const LeaderboardPage = lazyNamed(() => import("./menu/LeaderboardPage"), "LeaderboardPage")

// Renders nothing - only here because the hook needs to sit inside <BrowserRouter>.
function ApplyUpdateOnNavigate() {
  useApplyUpdateOnNavigate()
  return null
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <ApplyUpdateOnNavigate />
          {/* Inside the router (it resets on navigation), outside AuthProvider (so a throw in
              there is caught too). */}
          <RouteErrorBoundary>
            <AuthProvider>
              <Suspense fallback={<div className="min-h-dvh bg-app-bg" />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/signup" element={<SignupPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  {/* Every other route needs a session; RequireAuth is a layout route
                      (renders <Outlet /> once logged in, redirects to /login otherwise) rather than
                      wrapping each element individually. */}
                  <Route element={<RequireAuth />}>
                    <Route path="/" element={<MainMenu />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/profile/edit" element={<EditProfilePage />} />
                    <Route path="/profile/password" element={<ChangePasswordPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                    <Route path="/admin/reports" element={<AdminReportsPage />} />
                    <Route path="/:gameType/:mode/leaderboard" element={<LeaderboardPage />} />
                    <Route path="/:gameType/:mode/game/:gameId/rounds" element={<RoundsPage />} />
                    <Route
                      path="/daily/:gameType/:mode/leaderboard"
                      element={<DailyLeaderboardPage />}
                    />
                    <Route path="/daily/:gameType/:mode" element={<DailyGameRoute />} />
                    <Route path="/:gameType/:mode" element={<GameRoute />} />
                  </Route>
                </Routes>
              </Suspense>
            </AuthProvider>
          </RouteErrorBoundary>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
