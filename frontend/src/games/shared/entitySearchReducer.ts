// State of EntitySearchInput's search-as-you-type dropdown. Several of these fields always change
// together (a new search clears the selection, the error and the "load more failed" row; a pick
// clears everything), so they move as one reducer instead of a handful of setters that each call
// site had to remember to update in step.

export interface EntitySearchState<T> {
  query: string
  // The excludeIds-filtered, currently rendered list.
  results: T[]
  open: boolean
  loading: boolean
  loadingMore: boolean
  hasMore: boolean
  // A failed search is shown as such (with a retry), never as "no results" - wrapped so the cause
  // itself can be any value, including a falsy one.
  searchError: { cause: unknown } | null
  // A failed next page keeps hasMore as it was and offers a retry row instead of silently ending
  // the list; automatic page loads stay off until the player retries.
  loadMoreFailed: boolean
  // Bumped by the search error's retry button to re-run the search for the same query.
  searchAttempt: number
  // -1 = nothing keyboard-selected yet. Index into `results`.
  selectedIndex: number
  // ArrowDown past the last row asked for the next page: once it lands, move the selection onto
  // its first new row instead of leaving it stuck on the old last one.
  advanceAfterLoad: boolean
}

export type EntitySearchAction<T> =
  | { type: "queryChanged"; query: string }
  // A letter typed anywhere on the page (focusOnTypeAnywhere) - appended to the query.
  | { type: "typed"; key: string }
  | { type: "opened" }
  | { type: "closed" }
  // The debounced search effect (re)started for the current query; `empty` = nothing to search.
  | { type: "searchStarted"; empty: boolean }
  | { type: "searchSucceeded"; results: T[]; hasMore: boolean }
  | { type: "searchFailed"; cause: unknown }
  | { type: "searchRetried" }
  | { type: "loadMoreStarted" }
  | { type: "loadMoreSucceeded"; results: T[]; hasMore: boolean }
  | { type: "loadMoreFailed" }
  | { type: "loadMoreSettled" }
  | { type: "selected"; index: number }
  // ArrowDown on the last row with more to load.
  | { type: "advanceRequested" }
  | { type: "picked" }

export function initialEntitySearchState<T>(): EntitySearchState<T> {
  return {
    query: "",
    results: [],
    open: false,
    loading: false,
    loadingMore: false,
    hasMore: false,
    searchError: null,
    loadMoreFailed: false,
    searchAttempt: 0,
    selectedIndex: -1,
    advanceAfterLoad: false,
  }
}

export function entitySearchReducer<T>(
  state: EntitySearchState<T>,
  action: EntitySearchAction<T>,
): EntitySearchState<T> {
  switch (action.type) {
    case "queryChanged":
      return { ...state, query: action.query }
    case "typed":
      return { ...state, query: state.query + action.key }
    case "opened":
      return { ...state, open: true }
    case "closed":
      return { ...state, open: false }
    case "searchStarted":
      return {
        ...state,
        selectedIndex: -1,
        searchError: null,
        loadMoreFailed: false,
        advanceAfterLoad: false,
        loading: !action.empty,
        ...(action.empty && { results: [], hasMore: false }),
      }
    case "searchSucceeded":
      return {
        ...state,
        loading: false,
        results: action.results,
        hasMore: action.hasMore,
        // A selection made against the previous list (two quick ArrowDowns while this search was
        // in flight) must stay valid against the new, possibly shorter, one.
        selectedIndex: Math.min(state.selectedIndex, action.results.length - 1),
      }
    case "searchFailed":
      return {
        ...state,
        loading: false,
        results: [],
        hasMore: false,
        selectedIndex: -1,
        searchError: { cause: action.cause },
      }
    case "searchRetried":
      return { ...state, searchAttempt: state.searchAttempt + 1 }
    case "loadMoreStarted":
      return { ...state, loadMoreFailed: false, loadingMore: true }
    case "loadMoreSucceeded": {
      const results = [...state.results, ...action.results]
      return {
        ...state,
        results,
        hasMore: action.hasMore,
        advanceAfterLoad: false,
        selectedIndex: state.advanceAfterLoad
          ? Math.min(state.selectedIndex + 1, results.length - 1)
          : state.selectedIndex,
      }
    }
    case "loadMoreFailed":
      return { ...state, loadMoreFailed: true, advanceAfterLoad: false }
    case "loadMoreSettled":
      return { ...state, loadingMore: false }
    case "selected":
      return { ...state, selectedIndex: action.index }
    case "advanceRequested":
      return { ...state, advanceAfterLoad: true }
    case "picked":
      return {
        ...state,
        query: "",
        results: [],
        hasMore: false,
        searchError: null,
        loadMoreFailed: false,
        selectedIndex: -1,
        open: false,
        advanceAfterLoad: false,
      }
  }
}
