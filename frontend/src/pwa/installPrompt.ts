import { useSyncExternalStore } from "react"

// Chromium's install prompt (not in TypeScript's DOM types: it's non-standard). The browser fires
// `beforeinstallprompt` once, early, when the app qualifies for installing; holding on to the
// event is what lets a button show the prompt later, from a click. Safari/Firefox never fire it,
// so there the button simply never appears.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function set(next: BeforeInstallPromptEvent | null) {
  deferred = next
  for (const listener of listeners) listener()
}

// Called once at startup (main.tsx), before the event can have fired.
export function captureInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Keeps the browser's own mini-infobar from showing: the app offers installing itself.
    e.preventDefault()
    set(e as BeforeInstallPromptEvent)
  })
  window.addEventListener("appinstalled", () => set(null))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Whether installing can be offered right now, and the function that shows the prompt. A prompt
// can be shown only once: whatever the player answers, it's spent and the offer goes away.
export function useInstallPrompt(): { canInstall: boolean; install: () => Promise<void> } {
  const event = useSyncExternalStore(
    subscribe,
    () => deferred,
    () => null,
  )
  async function install() {
    if (!event) return
    set(null)
    await event.prompt()
    await event.userChoice
  }
  return { canInstall: event !== null, install }
}
