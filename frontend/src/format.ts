// Locale-aware display of numbers and calendar dates, for the places that render one outside a
// translation string (inside one, i18next's own `{{value, number}}` / `{{date, datetime(...)}}`
// formatting does the same job).

export function formatNumber(value: number, language: string): string {
  return new Intl.NumberFormat(language).format(value)
}

// A calendar day stored as "yyyy-mm-dd". Parsed and formatted in UTC: `new Date("2026-12-22")` is
// UTC midnight, which a west-of-UTC local zone would otherwise show as the day before.
export function formatIsoDate(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(iso),
  )
}
