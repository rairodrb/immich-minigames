import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import { i18nReady } from "./i18n"
import { initMotion } from "./motion"
import { installPreloadErrorReload } from "./preloadErrorReload"
import { captureInstallPrompt } from "./pwa/installPrompt"
import { registerServiceWorker } from "./pwa/register"
import App from "./App.tsx"

registerServiceWorker()
captureInstallPrompt()
installPreloadErrorReload()
initMotion()

function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// Waits for the active language's bundle (loaded via import(), see i18n/index.ts) instead of
// rendering immediately - otherwise the first paint would flash raw translation keys. If that
// bundle can't be fetched at all, the app still renders: raw keys beat a permanently blank page.
i18nReady.then(render, (error: unknown) => {
  console.error("Language bundle failed to load", error)
  render()
})
