import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { getDailyLeaderboard } from "../../api/daily"
import { personThumbnailUrl } from "../../api/games"
import type { DailyLeaderboardEntryOut } from "../../api/types/leaderboard"
import { useAuth } from "../../auth/useAuth"
import { ChevronDownIcon } from "../shared/icons"
import { PersonAvatar } from "../shared/PersonAvatar"
import { useDismissable } from "../shared/useDismissable"

function avatarSrc(skinPersonId: string | null): string | null {
  return skinPersonId ? personThumbnailUrl(skinPersonId) : null
}

// Whose game of a daily is on screen, and a menu to see how someone else played the same one. Floats
// under the back button, the one spot every game's review leaves free. Renders nothing until it
// knows of another game to offer - including when the list fails to load, since the game itself is
// still there to look at.
export function DailyPlayerPicker({
  gameType,
  mode,
  date,
  gameId,
  onSelect,
}: {
  gameType: string
  mode: string
  date: string
  // The game on screen.
  gameId: string
  onSelect: (gameId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [entries, setEntries] = useState<DailyLeaderboardEntryOut[]>([])
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useDismissable(open, rootRef, () => setOpen(false))

  useEffect(() => {
    let cancelled = false
    getDailyLeaderboard(gameType, mode, date)
      .then((board) => {
        if (!cancelled) setEntries(board.entries.filter((entry) => entry.game_id !== null))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [gameType, mode, date])

  if (!entries.some((entry) => entry.game_id !== gameId)) return null

  // The list stops at the leaderboard's own cut, so the viewer's game may not be in it - and theirs
  // is the only one reachable from outside the list.
  const current = entries.find((entry) => entry.game_id === gameId)
  const currentName = current
    ? (current.username ?? t("common.deletedAccount"))
    : (user?.username ?? "")
  const currentSkin = current ? current.skin_person_id : (user?.skin_person_id ?? null)

  return (
    <div
      ref={rootRef}
      className="fixed top-[calc(70px_+_env(safe-area-inset-top))] edge-left z-40 md:top-[calc(5.5rem_+_env(safe-area-inset-top))]"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t("common.rounds.playerPicker", { name: currentName })}
        className="flex h-11 items-center gap-1 rounded-full border border-line-strong bg-surface p-1 pr-2 text-body shadow-card transition-colors hover:bg-hover-tint md:gap-2 md:pr-3"
      >
        <span className="size-8 flex-none">
          <PersonAvatar src={avatarSrc(currentSkin)} alt="" size="fill" />
        </span>
        <span className="hidden max-w-40 truncate text-[15px] font-semibold md:inline">
          {currentName}
        </span>
        <ChevronDownIcon size={14} />
      </button>

      {open && (
        <ul className="mt-2 max-h-[50dvh] w-64 max-w-[calc(100vw_-_36px)] overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-card">
          {entries.map((entry) => (
            <li key={entry.game_id}>
              <button
                type="button"
                aria-current={entry.game_id === gameId ? "true" : undefined}
                onClick={() => {
                  setOpen(false)
                  if (entry.game_id && entry.game_id !== gameId) onSelect(entry.game_id)
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors ${
                  entry.game_id === gameId ? "bg-primary/10" : "hover:bg-hover-tint"
                }`}
              >
                <span className="size-8 flex-none">
                  <PersonAvatar src={avatarSrc(entry.skin_person_id)} alt="" size="fill" />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                  {entry.username ?? t("common.deletedAccount")}
                </span>
                <span className="flex-none font-mono text-sm font-bold text-muted">
                  {new Intl.NumberFormat(i18n.language).format(entry.best_score)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
