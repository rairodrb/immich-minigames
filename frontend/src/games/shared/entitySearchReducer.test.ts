import { describe, expect, it } from "vitest"

import type { EntitySearchState } from "./entitySearchReducer"
import { entitySearchReducer, initialEntitySearchState } from "./entitySearchReducer"

type Entry = { id: string; name: string }

const a = { id: "a", name: "Ana" }
const b = { id: "b", name: "Bea" }
const c = { id: "c", name: "Ceci" }

function state(overrides: Partial<EntitySearchState<Entry>> = {}): EntitySearchState<Entry> {
  return { ...initialEntitySearchState<Entry>(), ...overrides }
}

describe("entitySearchReducer", () => {
  it("a new search clears the selection, the error and the failed-page row together", () => {
    const next = entitySearchReducer(
      state({
        query: "an",
        results: [a, b],
        selectedIndex: 1,
        searchError: { cause: new Error() },
        loadMoreFailed: true,
        advanceAfterLoad: true,
      }),
      { type: "searchStarted", empty: false },
    )
    expect(next).toMatchObject({
      selectedIndex: -1,
      searchError: null,
      loadMoreFailed: false,
      advanceAfterLoad: false,
      loading: true,
    })
    // The previous results stay up while the debounced search is pending.
    expect(next.results).toEqual([a, b])
  })

  it("an emptied query clears the list instead of loading", () => {
    const next = entitySearchReducer(state({ results: [a], hasMore: true, loading: true }), {
      type: "searchStarted",
      empty: true,
    })
    expect(next).toMatchObject({ results: [], hasMore: false, loading: false })
  })

  it("keeps a selection made against the previous list valid against a shorter new one", () => {
    const next = entitySearchReducer(state({ results: [a, b, c], selectedIndex: 2 }), {
      type: "searchSucceeded",
      results: [a],
      hasMore: false,
    })
    expect(next.selectedIndex).toBe(0)
  })

  it("a failed search shows as an error, never as an empty result", () => {
    const cause = new Error("429")
    const next = entitySearchReducer(state({ results: [a], loading: true }), {
      type: "searchFailed",
      cause,
    })
    expect(next).toMatchObject({ loading: false, results: [], searchError: { cause } })
  })

  it("moves the selection onto the first new row once a requested page lands", () => {
    let s = state({ results: [a], selectedIndex: 0, hasMore: true })
    s = entitySearchReducer(s, { type: "advanceRequested" })
    s = entitySearchReducer(s, { type: "loadMoreStarted" })
    s = entitySearchReducer(s, { type: "loadMoreSucceeded", results: [b, c], hasMore: false })
    expect(s.results).toEqual([a, b, c])
    expect(s.selectedIndex).toBe(1)
    expect(s.advanceAfterLoad).toBe(false)
  })

  it("leaves the selection alone for a page nobody asked to advance into", () => {
    const next = entitySearchReducer(state({ results: [a], selectedIndex: 0 }), {
      type: "loadMoreSucceeded",
      results: [b],
      hasMore: true,
    })
    expect(next.selectedIndex).toBe(0)
  })

  it("a failed page drops a pending advance", () => {
    const next = entitySearchReducer(state({ advanceAfterLoad: true }), { type: "loadMoreFailed" })
    expect(next).toMatchObject({ loadMoreFailed: true, advanceAfterLoad: false })
  })

  it("a pick resets the whole dropdown", () => {
    const next = entitySearchReducer(
      state({ query: "an", results: [a], hasMore: true, selectedIndex: 0, open: true }),
      { type: "picked" },
    )
    expect(next).toMatchObject({
      query: "",
      results: [],
      hasMore: false,
      selectedIndex: -1,
      open: false,
    })
  })

  it("appends a letter typed anywhere on the page", () => {
    expect(entitySearchReducer(state({ query: "a" }), { type: "typed", key: "n" }).query).toBe("an")
  })
})
