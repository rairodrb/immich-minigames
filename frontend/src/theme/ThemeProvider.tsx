import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react"
import type { ReactNode } from "react"

import { readStorage, writeStorage } from "../safeStorage"
import { ThemeContext } from "./themeContext"
import type { ResolvedTheme, ThemePreference } from "./themeContext"

// Keep in sync with public/theme-init.js, which sets the initial .dark/.light class on <html>
// before first paint (avoiding a flash of the wrong theme) - this key must match.
const STORAGE_KEY = "minigames-theme"

function readStoredPreference(): ThemePreference {
  const stored = readStorage(STORAGE_KEY)
  return stored === "light" || stored === "dark" ? stored : "system"
}

const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)"

function systemScheme(): ResolvedTheme {
  return window.matchMedia(SYSTEM_DARK_QUERY).matches ? "dark" : "light"
}

function subscribeToSystemScheme(onChange: () => void): () => void {
  const mql = window.matchMedia(SYSTEM_DARK_QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

// The status bar color for each theme (AppHeader's bg-surface) - same values as index.html's
// theme-color metas and public/theme-init.js, which sets them before first paint.
const THEME_COLORS: Record<ResolvedTheme, string> = { light: "#ffffff", dark: "#1d1f23" }

function applyResolvedClass(resolved: ResolvedTheme) {
  const root = document.documentElement
  root.classList.remove("light", "dark")
  root.classList.add(resolved)
  // Both metas, whichever one the system scheme selects: the app's own choice wins over it.
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((meta) => meta.setAttribute("content", THEME_COLORS[resolved]))
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference)
  // Read live from the OS on every render, so following "system" tracks it with no state of its own.
  const system = useSyncExternalStore(subscribeToSystemScheme, systemScheme)
  const resolved: ResolvedTheme = preference === "system" ? system : preference

  // Applied before paint. public/theme-init.js has already put the same class on <html> before the
  // first one - it resolves the same stored preference against the same media query - so the
  // first run here changes nothing on screen, and there's no React-caused flash.
  useLayoutEffect(() => {
    applyResolvedClass(resolved)
  }, [resolved])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    writeStorage(STORAGE_KEY, next === "system" ? null : next)
  }, [])

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  )
}
