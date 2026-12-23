import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { listDailySettings, listGameSettings } from "../api/admin"
import { apiErrorMessage } from "../api/errors"
import { queryKeys, setQueryDataNow } from "../api/queryClient"
import type { DailySettingsOut, GameSettingsOut } from "../api/types/admin"
import { GAME_CATALOG } from "../games/catalog"
import { AdminGameRow } from "./AdminGameRow"
import { SettingAccordion } from "./SettingAccordion"

// Same "gameType:mode" convention as menu/GameSection.tsx's `records` Map.
function settingsKey(gameType: string, mode: string): string {
  return `${gameType}:${mode}`
}

// Read-modify-write helper for both list-of-settings caches below.
function replaceByKey<T extends { game_type: string; mode: string }>(
  list: T[] | undefined,
  updated: T,
): T[] {
  const prev = list ?? []
  const idx = prev.findIndex((s) => s.game_type === updated.game_type && s.mode === updated.mode)
  if (idx === -1) return [...prev, updated]
  const next = [...prev]
  next[idx] = updated
  return next
}

// One top-level accordion per game, each with one nested row per mode. Fetches every
// (game_type, mode)'s settings in one request, then renders a nested row per GAME_CATALOG mode
// (the same source of truth already used elsewhere for game/mode titles) so a mode with no
// persisted override yet still gets a row showing its defaults. Also fetches the daily config for
// every mode alongside the normal settings (one extra request, same shape) and threads it into
// each AdminGameRow, which
// renders the "Activar juego diario" toggle + daily-only settings inline below the normal ones.
export function AdminGamesSection() {
  const { t } = useTranslation()
  const gameSettingsQuery = useQuery({
    queryKey: queryKeys.adminGameSettings,
    queryFn: listGameSettings,
  })
  const dailySettingsQuery = useQuery({
    queryKey: queryKeys.adminDailySettings,
    queryFn: listDailySettings,
  })
  const gameSettingsValue = gameSettingsQuery.data
  const dailySettingsValue = dailySettingsQuery.data

  const settingsByKey = useMemo(
    () =>
      gameSettingsValue &&
      Object.fromEntries(gameSettingsValue.map((s) => [settingsKey(s.game_type, s.mode), s])),
    [gameSettingsValue],
  )
  const dailyByKey = useMemo(
    () =>
      dailySettingsValue &&
      Object.fromEntries(dailySettingsValue.map((d) => [settingsKey(d.game_type, d.mode), d])),
    [dailySettingsValue],
  )

  function handleUpdated(updated: GameSettingsOut) {
    setQueryDataNow<GameSettingsOut[]>(queryKeys.adminGameSettings, (prev) =>
      replaceByKey(prev, updated),
    )
  }

  function handleDailyUpdated(updated: DailySettingsOut) {
    setQueryDataNow<DailySettingsOut[]>(queryKeys.adminDailySettings, (prev) =>
      replaceByKey(prev, updated),
    )
  }

  // A load failure still shows a real message - but a value already sitting in cache from an
  // earlier visit stays visible underneath it instead of being replaced by the error.
  const loadError = gameSettingsQuery.error ?? dailySettingsQuery.error
  const errorMessage = loadError ? (apiErrorMessage(loadError) ?? t("auth.error.generic")) : null

  if (!settingsByKey || !dailyByKey) {
    if (errorMessage) return <p className="text-sm font-semibold text-rose-600">{errorMessage}</p>
    return <p className="text-sm text-faint">{t("admin.games.loading")}</p>
  }

  return (
    <>
      {errorMessage && <p className="mb-4 text-sm font-semibold text-rose-600">{errorMessage}</p>}
      {GAME_CATALOG.map((game) => (
        <SettingAccordion
          key={game.gameType}
          title={t(game.gameTitleKey)}
          description={t("admin.games.description")}
        >
          {game.modes.map((mode) => {
            const settings = settingsByKey[settingsKey(game.gameType, mode.mode)]
            const daily = dailyByKey[settingsKey(game.gameType, mode.mode)]
            if (!settings || !daily) return null
            return (
              <AdminGameRow
                // AdminGameRow's several useState()s only derive from settings/daily on mount -
                // keying by mode alone (already unique within this per-game loop) wouldn't force a
                // remount if GAME_CATALOG's shape ever changed under it; this is a low-cost extra
                // guard against exactly that, not a fix for values changing while mounted.
                key={settingsKey(game.gameType, mode.mode)}
                gameType={game.gameType}
                mode={mode.mode}
                title={t(mode.modeTitleKey)}
                settings={settings}
                onUpdated={handleUpdated}
                dailySettings={daily}
                onDailyUpdated={handleDailyUpdated}
              />
            )
          })}
        </SettingAccordion>
      ))}
    </>
  )
}
