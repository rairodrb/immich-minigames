import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"

import { apiErrorMessage } from "../api/errors"
import { Button } from "../games/shared/Button"
import { GearIcon } from "../games/shared/icons"
import { AuthCard } from "./AuthCard"
import { ProfileAvatar, ProfileAvatarPlaceholder } from "./ProfileAvatar"
import { RecentGamesModal } from "./RecentGamesModal"
import { useAuth } from "./useAuth"
import { useGoBack } from "../useGoBack"

// Read-only account view - actual editing (username/full name/skin) lives on its own page,
// reached via "Edit profile" (see EditProfilePage.tsx), so this one stays a plain "here's your
// account" display.
export function ProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const goBack = useGoBack("/")
  const { user, logout, logoutEverywhere } = useAuth()
  const [busy, setBusy] = useState(false)
  // Which logout button is in flight, for its spinner.
  const [pendingLogout, setPendingLogout] = useState<"here" | "everywhere" | null>(null)
  const [logoutError, setLogoutError] = useState<{ cause: unknown } | null>(null)
  const [showRecentGames, setShowRecentGames] = useState(false)

  // RequireAuth (App.tsx) already guarantees a session before this page ever
  // mounts; this is just a TypeScript narrowing helper (user: User | null), not reachable at
  // runtime.
  if (!user) return null

  async function handleLogout(everywhere: boolean) {
    setBusy(true)
    setPendingLogout(everywhere ? "everywhere" : "here")
    setLogoutError(null)
    try {
      await (everywhere ? logoutEverywhere() : logout())
      navigate("/", { replace: true })
    } catch (cause) {
      // The session cookie is httpOnly, so a logout the server never confirmed can't be finished
      // client-side - the player is still logged in and has to know it.
      setLogoutError({ cause })
    } finally {
      setBusy(false)
      setPendingLogout(null)
    }
  }

  return (
    <AuthCard title={t("auth.profile.title")} backLabel={t("common.back")} onBack={goBack}>
      <Link
        to="/settings"
        aria-label={t("settings.title")}
        title={t("settings.title")}
        className="fixed edge-top edge-right z-30 flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-body shadow-card transition-colors hover:bg-hover-tint"
      >
        <GearIcon size={20} strokeWidth={2} />
      </Link>
      <div className="mb-6 flex justify-center">
        {user.skin_person_id ? (
          <ProfileAvatar key={user.skin_person_id} personId={user.skin_person_id} />
        ) : (
          <ProfileAvatarPlaceholder />
        )}
      </div>

      <dl className="flex flex-col gap-4">
        <div>
          <dt className="text-sm font-semibold text-muted">{t("auth.fields.fullName")}</dt>
          <dd className="text-[15px] text-ink">{user.full_name}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted">{t("auth.fields.username")}</dt>
          <dd className="text-[15px] text-ink">{user.username}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted">{t("auth.fields.email")}</dt>
          <dd className="text-[15px] text-ink">{user.email}</dd>
        </div>
      </dl>

      <p className="mt-6 text-center text-sm text-faint">
        {t("auth.profile.memberSince", { date: new Date(user.created_at).toLocaleDateString() })}
      </p>

      <Button
        variant="primary"
        className="mt-6 w-full py-2.5"
        onClick={() => navigate("/profile/edit")}
      >
        {t("auth.profile.edit")}
      </Button>
      <Button
        variant="secondary"
        className="mt-3 w-full py-2.5"
        onClick={() => navigate("/profile/password")}
      >
        {t("auth.profile.changePassword.title")}
      </Button>
      <Button
        variant="secondary"
        className="mt-3 w-full py-2.5"
        onClick={() => setShowRecentGames(true)}
      >
        {t("auth.profile.viewGames")}
      </Button>
      {user.is_admin && (
        <Button
          variant="secondary"
          className="mt-3 w-full py-2.5"
          onClick={() => navigate("/admin")}
        >
          {t("auth.profile.adminPanel")}
        </Button>
      )}
      <Button
        variant="secondary"
        className="mt-3 w-full py-2.5"
        onClick={() => handleLogout(false)}
        disabled={busy}
        loading={pendingLogout === "here"}
      >
        {t("auth.profile.logout")}
      </Button>
      <Button
        variant="secondary"
        className="mt-3 w-full py-2.5"
        onClick={() => handleLogout(true)}
        disabled={busy}
        loading={pendingLogout === "everywhere"}
      >
        {t("auth.profile.logoutEverywhere")}
      </Button>
      {logoutError && (
        <p className="mt-2 text-sm font-semibold text-rose-600">
          {apiErrorMessage(logoutError.cause) ?? t("auth.profile.logoutError")}
        </p>
      )}

      {showRecentGames && <RecentGamesModal onClose={() => setShowRecentGames(false)} />}
    </AuthCard>
  )
}
