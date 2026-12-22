import i18n from "i18next"
import { initReactI18next } from "react-i18next"

import { readStorage, writeStorage } from "../safeStorage"
import { FALLBACK_LANGUAGE, asLanguage } from "./languages"
import type { Language } from "./languages"

const STORAGE_KEY = "minigames-lang"

export { SUPPORTED_LANGUAGES, asLanguage } from "./languages"
export type { Language } from "./languages"

function readStoredLanguage(): Language {
  return asLanguage(readStorage(STORAGE_KEY))
}

// Loaded via import() instead of a static top-level import - with two languages the saving is
// noise, but more languages are already planned, and at 4 languages loading all of them upfront to
// use one stops being noise. `loading` dedupes repeat calls (switching back to a language already
// loaded once this session, or the initial language also being the fallback one) - by promise,
// not by "done", so two calls racing each other still share one load.
const loaders: Record<Language, () => Promise<{ default: Record<string, unknown> }>> = {
  en: () => import("./locales/en.json"),
  es: () => import("./locales/es.json"),
  fr: () => import("./locales/fr.json"),
  de: () => import("./locales/de.json"),
}
const loading = new Map<Language, Promise<void>>()

function loadLanguage(lang: Language): Promise<void> {
  let promise = loading.get(lang)
  if (!promise) {
    promise = loaders[lang]().then(({ default: resources }) => {
      i18n.addResourceBundle(lang, "translation", resources)
    })
    // A failed load (offline, chunk gone after a deploy) must not stick: the next call retries.
    promise.catch(() => loading.delete(lang))
    loading.set(lang, promise)
  }
  return promise
}

// Switches the UI language and remembers it. The bundle is loaded first, so switching to a
// language not loaded yet doesn't flash the fallback language while it fetches; rejects (with the
// language unchanged) if it can't be fetched.
export async function setLanguage(lang: Language): Promise<void> {
  await loadLanguage(lang)
  writeStorage(STORAGE_KEY, lang)
  await i18n.changeLanguage(lang)
}

const initialLanguage = readStoredLanguage()

// Keeps <html lang> in step with the UI language (index.html ships "en"): screen readers pick
// their pronunciation from it, and the browser's own "translate this page?" prompt reads it too.
// Registered before init() so the initial language is covered by the same path as every later
// changeLanguage().
i18n.on("languageChanged", (lang) => {
  document.documentElement.lang = lang
})

// i18next only attaches addResourceBundle (and friends) to the instance inside init() - init()
// must run before loadLanguage() can call it, so init() goes first here, with no resources yet.
// Resolved once i18next is initialized and the initial language's bundle is loaded - main.tsx
// waits on this before its first render, so there's no flash of untranslated keys. The fallback
// bundle is always loaded alongside it: fallbackLng only helps if its resources are actually
// there, and without them a key missing from es/fr/de rendered as the raw key.
export const i18nReady = i18n
  .use(initReactI18next)
  .init({
    lng: initialLanguage,
    fallbackLng: FALLBACK_LANGUAGE,
    resources: {},
    interpolation: {
      escapeValue: false,
    },
  })
  .then(() => Promise.all([loadLanguage(initialLanguage), loadLanguage(FALLBACK_LANGUAGE)]))
  .then(() => undefined)

export default i18n
