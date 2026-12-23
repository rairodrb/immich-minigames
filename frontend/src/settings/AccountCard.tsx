import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { apiErrorMessage } from "../api/errors"
import { useAuth } from "../auth/useAuth"
import { Button } from "../games/shared/Button"
import { SettingCard } from "./SettingsPage"

export function AccountCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout, logoutEverywhere } = useAuth()
  // Which logout button is in flight, for its spinner.
  const [pendingLogout, setPendingLogout] = useState<"here" | "everywhere" | null>(null)
  const [logoutError, setLogoutError] = useState<{ cause: unknown } | null>(null)

  async function handleLogout(scope: "here" | "everywhere") {
    setPendingLogout(scope)
    setLogoutError(null)
    try {
      await (scope === "everywhere" ? logoutEverywhere() : logout())
      navigate("/", { replace: true })
    } catch (cause) {
      // The session cookie is httpOnly, so a logout the server never confirmed can't be finished
      // client-side - the player is still logged in and has to know it.
      setLogoutError({ cause })
    } finally {
      setPendingLogout(null)
    }
  }

  return (
    <SettingCard label={t("settings.account")}>
      <div className="flex flex-col gap-3">
        <Button
          variant="secondary"
          className="w-full py-2.5"
          onClick={() => navigate("/profile/password")}
        >
          {t("auth.profile.changePassword.title")}
        </Button>
        <Button
          variant="danger"
          className="w-full py-2.5"
          onClick={() => handleLogout("here")}
          disabled={pendingLogout !== null}
          loading={pendingLogout === "here"}
        >
          {t("auth.profile.logout")}
        </Button>
        <Button
          variant="danger"
          className="w-full py-2.5"
          onClick={() => handleLogout("everywhere")}
          disabled={pendingLogout !== null}
          loading={pendingLogout === "everywhere"}
        >
          {t("auth.profile.logoutEverywhere")}
        </Button>
      </div>
      {logoutError && (
        <p className="mt-2 text-sm font-semibold text-danger">
          {apiErrorMessage(logoutError.cause) ?? t("auth.profile.logoutError")}
        </p>
      )}
    </SettingCard>
  )
}
