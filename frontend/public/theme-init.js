// Keep in sync with STORAGE_KEY in src/theme/ThemeProvider.tsx. Runs synchronously before any
// stylesheet/JS, so the correct .dark/.light class is on <html> before first paint - avoids a
// flash of the wrong theme. Mirrors Immich's own web app (class-on-<html> + localStorage), minus
// its JSON.parse quirk since we store a plain string, not JSON.
//
// A static file (not inline in index.html) so nginx's Content-Security-Policy can use a plain
// script-src 'self' without 'unsafe-inline'.
;(function () {
  var KEY = "minigames-theme"
  var stored = null
  try {
    stored = localStorage.getItem(KEY)
  } catch {
    // Storage blocked: follow the system theme rather than leave <html> without a theme class.
  }
  var preference = stored === "light" || stored === "dark" ? stored : "system"
  var resolved =
    preference === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : preference
  document.documentElement.classList.add(resolved)
  // The browser picks a theme-color by the *system* scheme (their media queries), so both get the
  // chosen theme's color - otherwise a dark app on a light system gets a white status bar. Keep the
  // two colors in sync with THEME_COLORS in src/theme/ThemeProvider.tsx.
  var color = resolved === "dark" ? "#1d1f23" : "#ffffff"
  var metas = document.querySelectorAll('meta[name="theme-color"]')
  for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", color)
})()
