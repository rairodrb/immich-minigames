import type { ReactNode } from "react"

// The bar at the top of a page, which only the content below scrolls under - menu/AppHeader.tsx and
// menu/SubPageLayout.tsx fill it in.
//
// On phones it's fixed rather than sticky: a sticky one travels with the page during iOS's
// rubber-band bounce, leaving a gap above it. The wrapper keeps its place in the page (the row, its
// border and the safe area). From `md:` up sticky is enough, and lays out beside the sidebar on
// its own; the wrapper steps aside there, since it would be all the header could stick within.
//
// The surface background extends up through `env(safe-area-inset-top)` (needs `viewport-fit=cover`
// in index.html's viewport meta) so it fills the notch/Dynamic Island area on iPhone.
export function PinnedHeader({ children }: { children: ReactNode }) {
  return (
    <div className="h-[calc(4rem_+_1px_+_env(safe-area-inset-top))] md:contents">
      <header className="fixed inset-x-0 top-0 z-10 border-b border-line bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:sticky md:inset-x-auto md:px-0">
        {children}
      </header>
    </div>
  )
}
