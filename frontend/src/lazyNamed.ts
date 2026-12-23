import { lazy } from "react"
import type { ComponentType, LazyExoticComponent } from "react"

// React.lazy() only takes a module's default export; every component here is a named export.
//   const AdminPage = lazyNamed(() => import("./admin/AdminPage"), "AdminPage")
// `any` props mirror React.lazy's own constraint; each component keeps its real props type.
type AnyComponent = ComponentType<any>

export function lazyNamed<M extends Record<K, AnyComponent>, K extends keyof M & string>(
  load: () => Promise<M>,
  name: K,
): LazyExoticComponent<M[K]> {
  return lazy(() => load().then((m) => ({ default: m[name] })))
}
