import type { ButtonHTMLAttributes } from "react"

import { Spinner } from "./Spinner"

type Variant = "primary" | "secondary" | "danger"

const variantClass: Record<Variant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "border border-line-soft bg-surface text-body hover:bg-hover-tint",
  danger:
    "border border-danger bg-surface text-danger hover:border-danger-hover hover:bg-danger-hover hover:text-on-danger",
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  // The request this button started is in flight: shows a spinner in place of the label (kept
  // invisible so the button doesn't change size) and blocks further clicks. Unlike `disabled` it
  // isn't dimmed, so "working on it" reads differently from "not available yet".
  loading?: boolean
}

/** Shared pill button - callers supply padding/flex layout via `className` (deliberately not
 * baked in here, since the guess buttons and the standalone screen buttons need different ones). */
export function Button({
  variant = "primary",
  className = "",
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const dimWhenDisabled = loading
    ? "disabled:cursor-wait"
    : "disabled:cursor-not-allowed disabled:opacity-60"
  return (
    <button
      className={`relative rounded-full text-[15px] font-bold transition-colors ${dimWhenDisabled} ${variantClass[variant]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          {/* `contents` keeps the caller's flex layout (icon + label) applying to the children. */}
          <span className="invisible contents">{children}</span>
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner className="h-5 w-5" inheritColor />
          </span>
        </>
      ) : (
        children
      )}
    </button>
  )
}
