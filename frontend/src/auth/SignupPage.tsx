import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { Link, Navigate, useNavigate } from "react-router-dom"

import { apiErrorMessage } from "../api/errors"
import { Button } from "../games/shared/Button"
import { AuthCard } from "./AuthCard"
import { AuthField } from "./AuthField"
import { useLinkSecret } from "./linkSecret"
import { useAuth } from "./useAuth"
import { useGoBack } from "../useGoBack"

export function SignupPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const goBack = useGoBack("/")
  const { user, loading, register } = useAuth()
  const [email, setEmail] = useState("")
  const [username, setUsername] = useState("")
  const [fullName, setFullName] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  // Pre-filled from the admin-generated link's #invite= (see admin/AdminInvitesSection.tsx) -
  // still editable, so a code shared out-of-band (not via the link itself) can be pasted in
  // directly too.
  const [inviteCode, setInviteCode] = useLinkSecret("invite")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to="/" replace />

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirmPassword) {
      setError(t("auth.error.passwordMismatch"))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await register({
        email,
        username,
        full_name: fullName,
        password,
        invite_code: inviteCode || undefined,
      })
      navigate("/", { replace: true })
    } catch (err) {
      setError(apiErrorMessage(err) ?? t("auth.error.generic"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      title={t("auth.signup.title")}
      backLabel={t("common.back")}
      onBack={goBack}
      footer={
        <>
          {t("auth.signup.hasAccount")}{" "}
          <Link to="/login" className="font-semibold text-primary hover:text-primary-hover">
            {t("auth.login.cta")}
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <AuthField
          name="fullName"
          type="text"
          label={t("auth.fields.fullName")}
          autoComplete="name"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <AuthField
          name="username"
          type="text"
          label={t("auth.fields.username")}
          autoComplete="username"
          minLength={3}
          maxLength={32}
          pattern="^[a-zA-Z0-9_\-]+$"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <AuthField
          name="email"
          type="email"
          label={t("auth.fields.email")}
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <AuthField
          name="password"
          type="password"
          label={t("auth.fields.password")}
          autoComplete="new-password"
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <AuthField
          name="confirmPassword"
          type="password"
          label={t("auth.fields.confirmPassword")}
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value)
          }}
        />
        <AuthField
          name="inviteCode"
          type="text"
          label={t("auth.signup.inviteCode")}
          // Not `required` - the very first account on a fresh install registers without one;
          // the backend is the source of truth and rejects a missing/
          // invalid code with a normal inline error either way.
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
        />
        {error && <p className="text-sm font-semibold text-rose-600">{error}</p>}
        <Button type="submit" variant="primary" className="mt-2 w-full py-2.5" disabled={busy}>
          {t("auth.signup.cta")}
        </Button>
      </form>
    </AuthCard>
  )
}
