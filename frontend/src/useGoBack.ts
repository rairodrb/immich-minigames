import { useLocation, useNavigate } from "react-router-dom"

// For every "Back"/"Volver" control. Pushing the parent page instead (navigate("/")) left
// [menu, game, menu] in the history, so the system back button then returned to the page just
// left. With an in-app page behind this one it steps back to it; on the first page of the session
// (opened from a link or a reload, react-router's "default" key) it replaces this entry with
// `fallback`, so there's still nowhere stale to go back to.
export function useGoBack(fallback: string): () => void {
  const navigate = useNavigate()
  const { key } = useLocation()
  return () => {
    if (key !== "default") navigate(-1)
    else navigate(fallback, { replace: true })
  }
}
