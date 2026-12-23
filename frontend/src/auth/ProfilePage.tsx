import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"

import { Button } from "../games/shared/Button"
import { GearIcon } from "../games/shared/icons"
import { AppHeader } from "../menu/AppHeader"
import { ProfileAvatar, ProfileAvatarPlaceholder } from "./ProfileAvatar"
import { RecentGamesModal } from "./RecentGamesModal"
import { useAuth } from "./useAuth"

function SettingsLink() {
  const { t } = useTranslation()
  return (
    <Link
      to="/settings"
      aria-label={t("settings.title")}
      title={t("settings.title")}
      className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-body transition-colors hover:bg-hover-tint"
    >
      <GearIcon size={22} strokeWidth={2} />
    </Link>
  )
}

// Read-only account view - actual editing (username/full name/skin) lives on its own page,
// reached via "Edit profile" (see EditProfilePage.tsx), so this one stays a plain "here's your
// account" display. Password and logout are in settings (settings/AccountCard.tsx).
export function ProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [showRecentGames, setShowRecentGames] = useState(false)

  // RequireAuth (App.tsx) already guarantees a session before this page ever
  // mounts; this is just a TypeScript narrowing helper (user: User | null), not reachable at
  // runtime.
  if (!user) return null

  return (
    <div className="min-h-page bg-app-bg">
      <AppHeader action={<SettingsLink />} />
      <main className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        <div className="flex min-h-11 items-center justify-between">
          <h1 className="text-2xl font-bold text-ink">{t("auth.profile.title")}</h1>
          {/* AppHeader, where it goes on phones, isn't there from `md:` up. */}
          <div className="hidden md:block">
            <SettingsLink />
          </div>
        </div>
        <div className="mx-auto mt-6 max-w-sm">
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
            {t("auth.profile.memberSince", {
              date: new Date(user.created_at).toLocaleDateString(),
            })}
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

          {showRecentGames && <RecentGamesModal onClose={() => setShowRecentGames(false)} />}
        </div>
      </main>
    </div>
  )
}
