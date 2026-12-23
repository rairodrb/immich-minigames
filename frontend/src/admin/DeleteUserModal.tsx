import { useState } from "react"
import type { FormEvent } from "react"
import { useTranslation } from "react-i18next"

import { deleteUser } from "../api/admin"
import { apiErrorMessage } from "../api/errors"
import type { User } from "../api/types/auth"
import { AuthField } from "../auth/AuthField"
import { Button } from "../games/shared/Button"
import { Modal, ModalTitle } from "../games/shared/Modal"

// Irreversible, so it takes typing the account's username rather than just a second click.
export function DeleteUserModal({
  user,
  onDeleted,
  onClose,
}: {
  user: User
  onDeleted: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await deleteUser(user.id)
      onDeleted()
    } catch (err) {
      setError(apiErrorMessage(err) ?? t("auth.error.generic"))
      setBusy(false)
    }
  }

  return (
    <Modal onClose={onClose}>
      <ModalTitle>{t("admin.users.delete.title", { username: user.username })}</ModalTitle>
      <p className="mt-2 text-sm text-body">{t("admin.users.delete.message")}</p>
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
        <AuthField
          name="confirm-username"
          type="text"
          label={t("admin.users.delete.confirmLabel", { username: user.username })}
          autoComplete="off"
          autoCapitalize="none"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        {error && <p className="text-sm font-semibold text-danger">{error}</p>}
        <div className="flex justify-center gap-3">
          <Button
            type="submit"
            variant="danger"
            className="px-5 py-2.5"
            disabled={typed.trim() !== user.username}
            loading={busy}
          >
            {t("admin.users.delete.confirm")}
          </Button>
          <Button type="button" variant="secondary" className="px-5 py-2.5" onClick={onClose}>
            {t("common.exitConfirm.cancel")}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
