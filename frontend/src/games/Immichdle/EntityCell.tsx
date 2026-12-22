import { PersonAvatar } from "../shared/PersonAvatar"

// Identifies the person or album of one GuessTable row (a guess, or the target row) - thumbnail
// above name on mobile (a compact vertical header - PERSON_COL is too narrow on mobile for
// side-by-side to breathe), beside it on desktop (where PERSON_COL grows to fill leftover width -
// see guessTableColumns.ts).
export function EntityCell({ src, name }: { src: string; name: string | null }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 px-1 text-center md:flex-row md:justify-start md:gap-3 md:px-3 md:text-left">
      <PersonAvatar src={src} alt={name ?? ""} size="md" />
      <span className="line-clamp-2 text-[11px] font-bold text-ink md:text-sm">{name}</span>
    </div>
  )
}
