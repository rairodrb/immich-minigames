// Addresses that changed because a game became a mode of another one, or a mode was
// renamed. Links to the old ones are
// still around: bookmarks, shared results, notifications already sent, the browser's history.
const MOVED: Record<string, string> = {
  "/geoguessr/distanceBetweenGuess": "/guessr/geoguessr",
  "/dateguessr/daysToDate": "/guessr/dateguessr",
  "/timeline/arcade": "/timeline/pictures",
}

// The current address of a page under an old one, whatever comes after the mode (leaderboard, a
// game's rounds) or before it (/daily) - null when the path isn't an old one.
export function movedPath(pathname: string): string | null {
  const prefix = pathname.startsWith("/daily/") ? "/daily" : ""
  const path = pathname.slice(prefix.length)
  for (const [from, to] of Object.entries(MOVED)) {
    if (path === from || path.startsWith(`${from}/`)) return prefix + to + path.slice(from.length)
  }
  return null
}
