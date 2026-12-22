import { useId } from "react"
import type { InputHTMLAttributes } from "react"

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string
  // The form field's name (what password managers and autofill key on). The element id is
  // generated, so two forms on one page can never collide.
  name: string
}

export function AuthField({ label, name, ...props }: AuthFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-body">
        {label}
      </label>
      <input
        id={id}
        name={name}
        className="rounded-xl border border-line-soft bg-surface px-3.5 py-2.5 text-base text-ink outline-none transition-colors focus:border-primary"
        {...props}
      />
    </div>
  )
}
