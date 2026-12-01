import { useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"

// A one-time secret (invite code, password-reset token) carried by an admin-generated link.
// Links put it in the fragment (`#invite=...`): browsers never send the fragment to the server,
// so the secret stays out of nginx's and any outer proxy's access logs, and out of Referer
// headers. The query string is still read as a fallback so links generated before the switch
// keep working until they expire.
//
// Once read, the secret is dropped from the address bar (a replace, not a new history entry) so it
// doesn't linger in history, bookmarks or a screenshot of the page.
export function useLinkSecret(name: string): [string, (value: string) => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const [value, setValue] = useState(
    () =>
      new URLSearchParams(location.hash.slice(1)).get(name) ??
      new URLSearchParams(location.search).get(name) ??
      "",
  )

  const hasSecretInUrl =
    new URLSearchParams(location.hash.slice(1)).has(name) ||
    new URLSearchParams(location.search).has(name)
  useEffect(() => {
    if (hasSecretInUrl) navigate(location.pathname, { replace: true })
  }, [hasSecretInUrl, location.pathname, navigate])

  return [value, setValue]
}

export function buildLinkWithSecret(path: string, name: string, secret: string): string {
  return `${window.location.origin}${path}#${new URLSearchParams({ [name]: secret })}`
}
