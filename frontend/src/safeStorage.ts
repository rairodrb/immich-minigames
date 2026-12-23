// localStorage for preferences that are nice to keep but never required (theme, language). Every
// access can throw, not just return null: storage disabled by the user or by policy, some private
// modes, a full quota. Reads fall back to "nothing stored" and writes are best effort, so the app
// keeps working for the current visit and only loses the preference on reload.

export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

// `null` removes the key.
export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // Best effort, see above.
  }
}
