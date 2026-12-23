import { useTranslation } from "react-i18next"

import { Button } from "../games/shared/Button"

// Shown instead of the whole app when the startup session check couldn't reach the backend - the
// player may well still be logged in, so this offers a retry rather than the login page.
export function ConnectionErrorScreen({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-app-bg px-6 text-center">
      <p className="max-w-md text-body">{t("common.connectionError.message")}</p>
      <Button variant="primary" className="px-6 py-3" onClick={onRetry}>
        {t("common.error.retry")}
      </Button>
    </div>
  )
}
