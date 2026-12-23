import { Component } from "react"
import type { ErrorInfo, ReactNode } from "react"
import { useLocation } from "react-router-dom"

import { ErrorScreen } from "./games/shared/GameScreens"

interface BoundaryProps {
  // Navigating elsewhere (e.g. the browser's back button) clears a caught error.
  resetKey: string
  children: ReactNode
}

interface BoundaryState {
  error: unknown
  resetKey: string
}

// Without this, any exception thrown while rendering left a blank page with no way out. Both
// buttons do a full page load rather than a React-side reset: the thing that failed may be a
// lazy-loaded chunk (React.lazy caches the rejection, so re-rendering would just fail again) or
// state left half-updated by the throw, and a fresh load clears either. Game progress lives on the
// server, so nothing is lost by it.
class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error }
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("Unhandled render error", error, info.componentStack)
  }

  render() {
    if (this.state.error !== null) return <RootRouteError />
    return this.props.children
  }
}

export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <Boundary resetKey={pathname}>{children}</Boundary>
}

// Also the router's errorElement for the root layout itself (whatever this boundary, rendered
// inside it, can't catch).
export function RootRouteError() {
  return (
    <ErrorScreen
      onRetry={() => window.location.reload()}
      onBack={() => window.location.assign("/")}
      busy={false}
    />
  )
}
