// Builds an API path with every interpolated value encoded as exactly one path segment:
//
//   apiClient.get(path`/games/${gameId}`)
//
// Some of these values come straight from the page URL (RoundsPage's :gameId), so a link carrying
// "..%2F" in it would otherwise reach a different API route, authenticated with the cookie of
// whoever opened it. encodeURIComponent takes care of "/", "?", "#" and friends, but not of a
// segment that is just "." or ".." - URL parsing treats those (even percent-encoded) as "this
// directory"/"go up one", so they're refused outright, along with an empty segment.
export function path(strings: TemplateStringsArray, ...segments: Array<string | number>): string {
  let out = strings[0] ?? ""
  segments.forEach((segment, i) => {
    const value = String(segment)
    if (value === "" || value === "." || value === "..") {
      throw new Error(`invalid path segment: ${JSON.stringify(value)}`)
    }
    out += encodeURIComponent(value) + (strings[i + 1] ?? "")
  })
  return out
}
