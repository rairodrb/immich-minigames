import { useTranslation } from "react-i18next"

import { Button } from "./Button"
import { Modal, ModalTitle } from "./Modal"

interface ConfirmExitModalProps {
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmExitModal({ onConfirm, onCancel }: ConfirmExitModalProps) {
  const { t } = useTranslation()
  return (
    <Modal onClose={onCancel} cardClassName="max-w-sm text-center">
      <ModalTitle>{t("common.exitConfirm.title")}</ModalTitle>
      <p className="mt-2 text-sm text-muted">{t("common.exitConfirm.message")}</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button variant="danger" className="px-5 py-2.5" onClick={onConfirm}>
          {t("common.exitConfirm.confirm")}
        </Button>
        <Button variant="secondary" className="px-5 py-2.5" onClick={onCancel}>
          {t("common.exitConfirm.cancel")}
        </Button>
      </div>
    </Modal>
  )
}
