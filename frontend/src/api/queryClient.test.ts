import { beforeEach, describe, expect, it } from "vitest"

import { queryClient, resetAllQueries, setQueryDataNow } from "./queryClient"

const KEY = ["status"]

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

beforeEach(() => {
  queryClient.clear()
})

describe("setQueryDataNow", () => {
  it("is not overwritten by a fetch that was already in flight", async () => {
    // Finishing a daily while the menu's GET /daily is still out: that answer predates the
    // change and must not bounce the screen back to "in progress" when it lands.
    queryClient.setQueryData(KEY, "in_progress")
    const request = deferred<string>()
    const fetching = queryClient.fetchQuery({ queryKey: KEY, queryFn: () => request.promise })

    setQueryDataNow<string>(KEY, () => "finished")
    expect(queryClient.getQueryData(KEY)).toBe("finished")

    request.resolve("in_progress")
    await fetching.catch(() => {})
    expect(queryClient.getQueryData(KEY)).toBe("finished")
  })

  it("does nothing when the updater has nothing to build on", async () => {
    const request = deferred<string>()
    const fetching = queryClient.fetchQuery({ queryKey: KEY, queryFn: () => request.promise })

    setQueryDataNow<string>(KEY, (prev) => (prev ? `${prev}!` : undefined))

    // The first-ever fetch was left alone, so it still resolves the query.
    request.resolve("loaded")
    await fetching
    expect(queryClient.getQueryData(KEY)).toBe("loaded")
  })
})

describe("resetAllQueries", () => {
  it("drops cached data and ignores an answer meant for the previous session", async () => {
    queryClient.setQueryData(["other"], "previous account")
    const request = deferred<string>()
    const fetching = queryClient.fetchQuery({ queryKey: KEY, queryFn: () => request.promise })

    resetAllQueries()
    request.resolve("previous account")
    await fetching.catch(() => {})

    expect(queryClient.getQueryData(["other"])).toBeUndefined()
    expect(queryClient.getQueryData(KEY)).toBeUndefined()
  })
})
