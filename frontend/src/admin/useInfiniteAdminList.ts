import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import type { InfiniteData, QueryKey } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import type { RefObject } from "react"
import { useTranslation } from "react-i18next"

import { apiErrorMessage } from "../api/errors"

// Load the next page once the list is scrolled to within this many px of the bottom - same
// threshold games/shared/PersonSearchInput.tsx uses for its own infinite-scroll results box.
const SCROLL_THRESHOLD_PX = 48

// What the server returned for one offset, plus whether it came back full. `full` is recorded at
// fetch time on purpose: a row later removed in place (a revoked invite) shortens `rows`, and
// reading "is there more?" off the current length would then wrongly end the list.
interface Page<T> {
  rows: T[]
  full: boolean
}

interface UseInfiniteAdminListResult<T> {
  items: T[] | null // null = first page still loading
  error: string | null
  loadingMore: boolean
  hasMore: boolean
  containerRef: RefObject<HTMLDivElement | null>
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void
  // In-place row edit/removal (see AdminUsersSection.tsx/AdminInvitesSection.tsx), applied to the
  // rows of every loaded page - callers only ever map or filter.
  updateItems: (update: (items: T[]) => T[]) => void
  // Full reset to page 1 - AdminInvitesSection.tsx needs this after generating a new invite, so
  // the freshly created one (which sorts first) shows up immediately.
  reload: () => void
}

// Infinite-scroll glue for any admin list backed by an offset/limit endpoint: the pages themselves
// are an infinite query (offset as the page param, "is there more" from whether a page came back
// full), and this adds what the query doesn't know about - the scroll threshold, and loading the
// next page on its own while the rows loaded so far don't even fill the box.
export function useInfiniteAdminList<T>(
  queryKey: QueryKey,
  fetchPage: (offset: number, limit: number) => Promise<T[]>,
  pageSize = 5,
): UseInfiniteAdminListResult<T> {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()

  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }): Promise<Page<T>> => {
      const rows = await fetchPage(pageParam, pageSize)
      return { rows, full: rows.length === pageSize }
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, _allPages, lastPageParam) =>
      lastPage.full ? lastPageParam + pageSize : undefined,
  })

  const items = query.data ? query.data.pages.flatMap((p) => p.rows) : null
  const error = query.error ? (apiErrorMessage(query.error) ?? t("auth.error.generic")) : null
  // Optimistic until the first page says otherwise. A failed page stops the list instead of being
  // asked for again - otherwise the auto-continue effect below would retry a failing endpoint in a
  // loop.
  const hasMore = !query.error && (query.data === undefined || query.hasNextPage)

  function loadMore() {
    if (query.isFetching || !hasMore) return
    // cancelRefetch: false joins a page already on its way instead of cancelling and re-requesting
    // it - two scroll events in the same tick (momentum scrolling) would otherwise both get through
    // before `isFetching` above re-renders as true.
    void query.fetchNextPage({ cancelRefetch: false })
  }

  function updateItems(update: (rows: T[]) => T[]) {
    queryClient.setQueryData<InfiniteData<Page<T>, number>>(queryKey, (prev) =>
      prev ? { ...prev, pages: prev.pages.map((p) => ({ ...p, rows: update(p.rows) })) } : prev,
    )
  }

  function reload() {
    void queryClient.resetQueries({ queryKey, exact: true })
  }

  // A page of pageSize short rows often doesn't overflow the scroll container at all, so onScroll
  // alone would never fire to pull in the next page - keep auto-loading right after each fetch
  // until either the container actually has something to scroll or there's nothing left to fetch.
  // No dependency array (mirrors PersonSearchInput.tsx) - layout needs re-checking after every
  // render, not just when `items` itself changes.
  useEffect(() => {
    const el = containerRef.current
    if (!el || query.isFetching || !hasMore || !items) return
    if (el.scrollHeight <= el.clientHeight) loadMore()
  })

  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_THRESHOLD_PX) {
      loadMore()
    }
  }

  return {
    items,
    error,
    loadingMore: query.isFetchingNextPage,
    hasMore,
    containerRef,
    onScroll,
    updateItems,
    reload,
  }
}
