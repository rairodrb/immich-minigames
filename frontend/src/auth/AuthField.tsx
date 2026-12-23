import { useId, useState } from "react"
import type { InputHTMLAttributes } from "react"
import { useTranslation } from "react-i18next"

import { EyeIcon, EyeOffIcon } from "../games/shared/icons"

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string
  // The form field's name (what password managers and autofill key on). The element id is
  // generated, so two forms on one page can never collide.
  name: string
}

const INPUT_CLASS =
  "w-full rounded-xl border border-line-soft bg-surface px-3.5 py-2.5 text-base text-ink outline-none transition-colors focus:border-primary"

export function AuthField({ label, name, type, ...props }: AuthFieldProps) {
  const { t } = useTranslation()
  const id = useId()
  const isPassword = type === "password"
  // A password field can be shown in clear text, to check a typo before submitting.
  const [revealed, setRevealed] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-body">
        {label}
      </label>
      {isPassword ? (
        <div className="relative">
          <input
            id={id}
            name={name}
            type={revealed ? "text" : "password"}
            className={`${INPUT_CLASS} pr-11`}
            {...props}
          />
          <button
            type="button"
            onClick={() => setRevealed((r) => !r)}
            aria-label={t(revealed ? "auth.fields.hidePassword" : "auth.fields.showPassword")}
            aria-pressed={revealed}
            aria-controls={id}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted transition-colors hover:text-ink"
          >
            {revealed ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
      ) : (
        <input id={id} name={name} type={type} className={INPUT_CLASS} {...props} />
      )}
    </div>
  )
}
