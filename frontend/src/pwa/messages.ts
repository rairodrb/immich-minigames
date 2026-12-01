// Page -> service worker message asking a waiting worker to activate. Shared between src/sw.ts
// (which listens for it) and register.ts (which sends it), for the same reason as cacheNames.ts.
export const SKIP_WAITING_MESSAGE = "SKIP_WAITING"
