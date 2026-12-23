import type { ReactNode } from "react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"

import { setNotificationLanguage } from "../api/notifications"
import { Button } from "../games/shared/Button"
import { SegmentedControl } from "../games/shared/SegmentedControl"
import { SUPPORTED_LANGUAGES, asLanguage, setLanguage } from "../i18n"
import type { Language } from "../i18n"
import type { ThemePreference } from "../theme/themeContext"
import { useTheme } from "../theme/useTheme"
import { AccountCard } from "./AccountCard"
import { NotificationsCard } from "./NotificationsCard"
import { ChevronLeftIcon } from "../games/shared/icons"
import { useInstallPrompt } from "../pwa/installPrompt"
import { useGoBack } from "../useGoBack"

// Language names are NOT run through i18next on purpose - a language's own display name
// shouldn't change depending on which language is currently active (same reason browsers/OSes
// show language pickers untranslated).
const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
}

function LanguageSelector() {
  const { t, i18n } = useTranslation()
  // The bundle for the chosen language couldn't be fetched (offline, say). The select itself stays
  // on the current language - it follows i18n.language, which never changed.
  const [loadFailed, setLoadFailed] = useState(false)
  const current = asLanguage(i18n.language)

  function handleChange(lang: Language) {
    setLoadFailed(false)
    setLanguage(lang).then(
      () => {
        // Keeps push notification copy (composed server-side, see api/dto/notifications.py's
        // SetLanguageIn) in sync with the UI language - best-effort: the interface's own language
        // switch can't depend on this backend call succeeding, and the worst case is that push stays
        // in the previous language until a later change gets through.
        setNotificationLanguage(lang).catch(() => {})
      },
      () => setLoadFailed(true),
    )
  }

  return (
    <>
      <select
        value={current}
        onChange={(e) => handleChange(asLanguage(e.target.value))}
        className="h-11 w-full cursor-pointer rounded-xl border border-line-soft bg-surface px-3.5 text-[15px] font-semibold text-ink outline-none transition-colors hover:bg-hover-tint focus:border-primary"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang} value={lang}>
            {LANGUAGE_LABELS[lang]}
          </option>
        ))}
      </select>
      {loadFailed && <p className="mt-2 text-sm text-danger">{t("settings.languageError")}</p>}
    </>
  )
}

function ThemeSelector() {
  const { t } = useTranslation()
  const { preference, setPreference } = useTheme()
  const options: { value: ThemePreference; label: string }[] = [
    { value: "light", label: t("settings.themeOptions.light") },
    { value: "dark", label: t("settings.themeOptions.dark") },
    { value: "system", label: t("settings.themeOptions.system") },
  ]
  return (
    <SegmentedControl options={options} value={preference} onChange={setPreference} size="lg" />
  )
}

// Only where the browser offers installing (Chromium, not yet installed) - elsewhere the card isn't
// there at all.
function InstallCard() {
  const { t } = useTranslation()
  const { canInstall, install } = useInstallPrompt()
  if (!canInstall) return null
  return (
    <SettingCard label={t("settings.install.title")}>
      <p className="mb-3 text-sm text-body">{t("settings.install.hint")}</p>
      <Button variant="primary" className="w-full py-2.5" onClick={() => void install()}>
        {t("settings.install.button")}
      </Button>
    </SettingCard>
  )
}

export function SettingCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-5">
      <p className="mb-2 text-xs font-semibold tracking-wide text-faint uppercase">{label}</p>
      {children}
    </div>
  )
}

// Reached from the profile's gear button (auth/ProfilePage.tsx). Same page shell as
// admin/AdminPage.tsx (sticky header + back link, max-w-3xl main) so it reads as a peer page.
export function SettingsPage() {
  const { t } = useTranslation()
  const goBack = useGoBack("/profile")

  return (
    <div className="min-h-page bg-app-bg">
      <header className="sticky top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center px-6 md:px-10">
          <Link
            to="/profile"
            // Steps back instead of pushing "/profile" again, but keeps the real href (open in new tab).
            onClick={(e) => {
              e.preventDefault()
              goBack()
            }}
            className="flex items-center gap-2 rounded-full py-2 pr-3 pl-2 text-sm font-semibold text-body transition-colors hover:bg-hover-tint"
          >
            <ChevronLeftIcon className="block shrink-0" />
            {/* Optical alignment nudge - see admin/AdminPage.tsx's identical back link. */}
            <span className="translate-y-[1px]">{t("common.back")}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8 md:px-10">
        <h1 className="text-2xl font-bold text-ink">{t("settings.title")}</h1>

        <SettingCard label={t("settings.language")}>
          <LanguageSelector />
        </SettingCard>
        <SettingCard label={t("settings.theme")}>
          <ThemeSelector />
        </SettingCard>
        <NotificationsCard />
        <InstallCard />
        <AccountCard />
      </main>
    </div>
  )
}
