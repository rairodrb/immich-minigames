import type { RenderHookOptions } from "@testing-library/react"
import type { ReactNode } from "react"

// For hook tests that reset the module registry per test (vi.resetModules, then dynamic imports):
// call this *after* the reset, so the query client it hands back is the same fresh singleton the
// hook under test imports, and React/@testing-library/react/@tanstack/react-query all come from
// that same registry - a provider built from the outer one would be a second React copy the hook
// never sees.
//
// The returned renderHook always mounts under a QueryClientProvider, nesting any wrapper the test
// passes inside it.
export async function importQueryEnv() {
  const react = await import("react")
  const rtl = await import("@testing-library/react")
  const { QueryClientProvider } = await import("@tanstack/react-query")
  const { queryClient, queryKeys } = await import("../api/queryClient")

  function renderHook<Result, Props>(
    callback: (props: Props) => Result,
    options: RenderHookOptions<Props> = {},
  ) {
    const Inner = options.wrapper
    const wrapper = ({ children }: { children: ReactNode }) =>
      react.createElement(
        QueryClientProvider,
        { client: queryClient },
        Inner ? react.createElement(Inner, null, children) : children,
      )
    return rtl.renderHook(callback, { ...options, wrapper })
  }

  return { queryClient, queryKeys, renderHook }
}
