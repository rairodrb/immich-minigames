import { readStorage, writeStorage } from "./safeStorage"

// How much the app moves: the player's own choice in settings, or whatever their OS asks for.
//
// The result lives in a class on <html>, which is what index.css cuts animations and transitions
// short on. Motion driven from JS (count-ups, the ruler's and the map's camera moves, smooth
// scrolling) asks prefersReducedMotion() and jumps straight to its end state instead.
export type MotionPreference = "reduce" | "full" | "system"

const STORAGE_KEY = "minigames-motion"
const REDUCED_CLASS = "reduce-motion"

function readStoredPreference(): MotionPreference {
  const stored = readStorage(STORAGE_KEY)
  return stored === "reduce" || stored === "full" ? stored : "system"
}

let preference = readStoredPreference()
const systemQuery =
  typeof window === "undefined"
    ? undefined
    : window.matchMedia?.("(prefers-reduced-motion: reduce)")

export function prefersReducedMotion(): boolean {
  return preference === "system" ? systemQuery?.matches === true : preference === "reduce"
}

function apply() {
  if (typeof document === "undefined") return
  document.documentElement.classList.toggle(REDUCED_CLASS, prefersReducedMotion())
}

export function getMotionPreference(): MotionPreference {
  return preference
}

export function setMotionPreference(next: MotionPreference) {
  preference = next
  writeStorage(STORAGE_KEY, next === "system" ? null : next)
  apply()
}

// Called once before the first render (main.tsx).
export function initMotion() {
  apply()
  systemQuery?.addEventListener("change", apply)
}
