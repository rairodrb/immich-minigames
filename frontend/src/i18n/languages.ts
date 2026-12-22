// The supported UI languages, apart from i18n/index.ts so a module can use them without pulling in
// i18next's setup (localStorage reads, bundle loading) - tests mock that one.
export const SUPPORTED_LANGUAGES = ["en", "es", "fr", "de"] as const
export type Language = (typeof SUPPORTED_LANGUAGES)[number]
export const FALLBACK_LANGUAGE: Language = "en"

export function asLanguage(value: string | null | undefined): Language {
  return SUPPORTED_LANGUAGES.find((lang) => lang === value) ?? FALLBACK_LANGUAGE
}
