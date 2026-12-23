import axios from "axios"
import { useEffect, useState } from "react"
import type { ReactNode } from "react"

import {
  changePassword as apiChangePassword,
  getMe,
  login as apiLogin,
  logout as apiLogout,
  logoutAll as apiLogoutAll,
  register as apiRegister,
  updateProfile as apiUpdateProfile,
  updateSkin as apiUpdateSkin,
} from "../api/auth"
import { apiClient } from "../api/client"
import { resetAllQueries } from "../api/queryClient"
import { clearThumbnailCache } from "../games/shared/thumbnailQueue"
import { clearApiCache } from "../pwa/clearApiCache"
import { unsubscribeDeviceEverywhere } from "../pwa/unsubscribeDevice"
import type {
  ChangePasswordIn,
  LoginIn,
  RegisterIn,
  UpdateProfileIn,
  User,
} from "../api/types/auth"
import { AuthContext } from "./authContext"
import { ConnectionErrorScreen } from "./ConnectionErrorScreen"
import { isNoSessionError } from "./sessionError"
import { LoadingScreen } from "../games/shared/LoadingScreen"

// "unreachable": the startup session check got no usable answer (network down, backend restarting,
// a 5xx from the proxy) - distinct from "no session", which is a real answer.
type SessionCheck = "loading" | "ready" | "unreachable"

// Everything cached on this device that belongs to whoever is logged in: API responses (memory and
// Cache Storage) and thumbnail blobs.
function clearSessionCaches() {
  resetAllQueries()
  clearApiCache()
  clearThumbnailCache()
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [sessionCheck, setSessionCheck] = useState<SessionCheck>("loading")
  // Bumped by the connection-error screen's retry, re-running the check below.
  const [checkAttempt, setCheckAttempt] = useState(0)
  const loading = sessionCheck === "loading"

  useEffect(() => {
    let cancelled = false
    getMe()
      .then((me) => {
        if (cancelled) return
        setUser(me)
        setSessionCheck("ready")
      })
      .catch((err: unknown) => {
        if (cancelled) return
        // A 401 here just means "no one is logged in" - not an error to surface. Anything that
        // isn't an answer about the session leaves `user` alone and offers a retry instead.
        if (isNoSessionError(err)) {
          setUser(null)
          setSessionCheck("ready")
        } else {
          setSessionCheck("unreachable")
        }
      })
    return () => {
      cancelled = true
    }
  }, [checkAttempt])

  function retrySessionCheck() {
    setSessionCheck("loading")
    setCheckAttempt((n) => n + 1)
  }

  // A session that dies mid-use (expired, or revoked by a password
  // change on another device) surfaces as a 401 on whatever request happens to be in flight next;
  // catch it globally here rather than in every screen that calls the API. login/getMe opt out via
  // skipAuthRedirect (see client.ts) - their 401s are normal control flow, handled locally.
  // No navigate() call here: RequireAuth (App.tsx) is the *only* place that reacts to `user` going
  // null by redirecting to /login, and it records the page to come back to itself.
  useEffect(() => {
    const id = apiClient.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        if (
          axios.isAxiosError(error) &&
          error.response?.status === 401 &&
          !error.config?.skipAuthRedirect
        ) {
          setUser(null)
          clearSessionCaches()
        }
        return Promise.reject(error)
      },
    )
    return () => apiClient.interceptors.response.eject(id)
  }, [])

  // These caches are cleared on every way a session can end or begin, not only on logout(): a
  // session that just expires never goes through logout(), and the next account to log in on the
  // same device would otherwise be served the previous one's private photos from Cache Storage
  // (per-origin, not per-session - see pwa/clearApiCache.ts). Cleared before setUser, so the first
  // screen of the new session doesn't start filling the cache that's about to be deleted.
  async function login(body: LoginIn) {
    const loggedInUser = await apiLogin(body)
    clearSessionCaches()
    setUser(loggedInUser)
    return loggedInUser
  }

  async function register(body: RegisterIn) {
    const registeredUser = await apiRegister(body)
    clearSessionCaches()
    setUser(registeredUser)
    return registeredUser
  }

  async function logout() {
    await unsubscribeDeviceEverywhere()
    await apiLogout()
    setUser(null)
    clearSessionCaches()
  }

  async function logoutEverywhere() {
    await unsubscribeDeviceEverywhere()
    await apiLogoutAll()
    setUser(null)
    clearSessionCaches()
  }

  async function updateProfile(body: UpdateProfileIn) {
    const updated = await apiUpdateProfile(body)
    setUser(updated)
    return updated
  }

  async function updateSkin(personId: string | null) {
    const updated = await apiUpdateSkin(personId)
    setUser(updated)
    return updated
  }

  async function changePassword(body: ChangePasswordIn) {
    const updated = await apiChangePassword(body)
    setUser(updated)
    return updated
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        logoutEverywhere,
        updateProfile,
        updateSkin,
        changePassword,
      }}
    >
      {sessionCheck === "loading" ? (
        <LoadingScreen />
      ) : sessionCheck === "unreachable" ? (
        <ConnectionErrorScreen onRetry={retrySessionCheck} />
      ) : (
        children
      )}
    </AuthContext.Provider>
  )
}
