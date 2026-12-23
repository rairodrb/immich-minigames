import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useBlocker } from "react-router-dom"

import { BackButton } from "./BackButton"
import { ConfirmExitModal } from "./ConfirmExitModal"

// Used mid-round instead of a plain BackButton: leaving here abandons the current round's
// unsubmitted guess (unlike the idle/error/finished screens' BackButton, which never has one), so
// it asks for confirmation first. The game itself is not abandoned - the idle screen's "Continuar"
// button on that mode's idle screen picks it back up exactly where this left it.
//
// The browser's own back button (or any other navigation off this page) asks the same question,
// for as long as this is mounted - i.e. only mid-round. A session that expired is let through to
// the login page without asking.
export function GuardedBackButton({ onExit }: { onExit: () => void }) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      nextLocation.pathname !== currentLocation.pathname && nextLocation.pathname !== "/login",
  )

  return (
    <>
      <BackButton label={t("common.back")} onClick={() => setConfirming(true)} />
      {confirming && <ConfirmExitModal onConfirm={onExit} onCancel={() => setConfirming(false)} />}
      {blocker.state === "blocked" && (
        <ConfirmExitModal onConfirm={() => blocker.proceed()} onCancel={() => blocker.reset()} />
      )}
    </>
  )
}
