import { ChevronLeftIcon } from "./icons"

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="fixed edge-top edge-left z-30 flex h-11 w-11 items-center justify-center rounded-full border border-line-strong bg-surface text-[15px] font-semibold text-body shadow-card transition-colors hover:bg-hover-tint md:h-auto md:w-auto md:justify-start md:gap-2 md:py-2.5 md:pr-[18px] md:pl-3.5"
    >
      <ChevronLeftIcon />
      <span className="hidden md:inline">{label}</span>
    </button>
  )
}
