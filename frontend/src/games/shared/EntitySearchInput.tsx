import { useEffect, useId, useReducer, useRef } from "react"
import { useTranslation } from "react-i18next"

import { apiErrorMessage } from "../../api/errors"
import { entitySearchReducer, initialEntitySearchState } from "./entitySearchReducer"
import { PersonAvatar } from "./PersonAvatar"
import { Spinner } from "./Spinner"
import { SearchIcon } from "./icons"

const DEBOUNCE_MS = 400
const PAGE_SIZE = 5
// Load the next page once the results list is scrolled to within this many px of the bottom.
const SCROLL_THRESHOLD_PX = 48
// Caps back-to-back *automatic* page loads that each add zero new visible rows (a full raw page
// whose every entry is in excludeIds) - without this, a long contiguous run of already-guessed
// entries in the backend's order would auto-fire one request per page until the table is
// exhausted, since a page that adds nothing never makes the results box overflow (the
// auto-continue effect's own stopping condition).
const EMPTY_PAGE_STREAK_LIMIT = 5

export interface EntitySearchInputProps<T extends { id: string; name: string }> {
  // One page of matches (api/games.ts's searchPersons/searchAlbums). Must be a stable reference:
  // the debounced search effect depends on it.
  search: (query: string, opts: { offset?: number; limit: number }) => Promise<{ results: T[] }>
  thumbnailUrl: (id: string) => string
  placeholder: string
  // Entries filtered out of the results rather than shown disabled. The debounced search effect
  // depends on this by reference, so callers keep it stable across unrelated re-renders.
  excludeIds: Set<string>
  onSelect: (id: string) => void
  disabled: boolean
  // Lets a letter typed anywhere on the page - not just while this input is focused - jump
  // straight into the search, for a screen with nothing else to type into (Immichdle). Left off
  // where a stray keypress has no obvious target (one search box per face in WhosThatPerson) or
  // isn't a type-to-search flow (the profile skin picker).
  focusOnTypeAnywhere?: boolean
  // A pick made here is being submitted - shows a spinner inside the input, since the caller has no
  // button of its own to show it on.
  pending?: boolean
}

function isTextEntryElement(el: Element): boolean {
  return (
    el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable
  )
}

// Debounced search-as-you-type input for picking a person or an album - accent-insensitive,
// per-token word-prefix match done by the backend, excludeIds filtered out of the results. Results
// page in via infinite scroll (see handleResultsScroll) - the dropdown's max-height only shows
// about 3 rows at once, so scrolling is the common case even though PAGE_SIZE fetches more than
// that per page.
export function EntitySearchInput<T extends { id: string; name: string }>({
  search,
  thumbnailUrl,
  placeholder,
  excludeIds,
  onSelect,
  disabled,
  focusOnTypeAnywhere = false,
  pending = false,
}: EntitySearchInputProps<T>) {
  const { t } = useTranslation()
  const [state, dispatch] = useReducer(
    entitySearchReducer<T>,
    undefined,
    initialEntitySearchState<T>,
  )
  const {
    query,
    results,
    open,
    loading,
    loadingMore,
    hasMore,
    searchError,
    loadMoreFailed,
    searchAttempt,
    selectedIndex,
  } = state
  const listboxId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const requestTokenRef = useRef(0)
  // Raw fetched-count offset for the next page - tracked separately from results.length since
  // results is filtered by excludeIds and would otherwise cause pages to be skipped/re-fetched.
  const offsetRef = useRef(0)
  const resultsBoxRef = useRef<HTMLDivElement>(null)
  // Consecutive loadMore() calls (any trigger) that added zero visible rows - see
  // EMPTY_PAGE_STREAK_LIMIT above. Reset on every new search and whenever a page does add rows.
  const emptyPageStreakRef = useRef(0)
  // The delayed close after a blur (it waits so a click on a result lands first). Cleared on
  // re-focus - otherwise blurring and quickly focusing again closes the list under the cursor - and
  // on unmount.
  const blurCloseTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(blurCloseTimerRef.current), [])

  useEffect(() => {
    const trimmed = query.trim()
    emptyPageStreakRef.current = 0
    dispatch({ type: "searchStarted", empty: !trimmed })
    // Invalidates a search still in flight too, or its response would fill the list back in
    // right after it was cleared.
    const token = ++requestTokenRef.current
    if (!trimmed) return
    const timer = setTimeout(async () => {
      try {
        const { results: found } = await search(trimmed, { limit: PAGE_SIZE })
        if (requestTokenRef.current !== token) return
        offsetRef.current = found.length
        dispatch({
          type: "searchSucceeded",
          results: found.filter((entry) => !excludeIds.has(entry.id)),
          hasMore: found.length === PAGE_SIZE,
        })
      } catch (err) {
        if (requestTokenRef.current === token) dispatch({ type: "searchFailed", cause: err })
      }
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query, excludeIds, searchAttempt, search])

  // `retry` is the failed-page row's own button: the only caller allowed past loadMoreFailed.
  async function loadMore({ retry = false } = {}) {
    const trimmed = query.trim()
    if (!trimmed || loading || loadingMore || !hasMore) return
    if (loadMoreFailed && !retry) return
    dispatch({ type: "loadMoreStarted" })
    const token = requestTokenRef.current
    try {
      const { results: found } = await search(trimmed, {
        offset: offsetRef.current,
        limit: PAGE_SIZE,
      })
      if (requestTokenRef.current !== token) return
      offsetRef.current += found.length
      const visible = found.filter((entry) => !excludeIds.has(entry.id))
      emptyPageStreakRef.current = visible.length > 0 ? 0 : emptyPageStreakRef.current + 1
      dispatch({ type: "loadMoreSucceeded", results: visible, hasMore: found.length === PAGE_SIZE })
    } catch {
      if (requestTokenRef.current === token) dispatch({ type: "loadMoreFailed" })
    } finally {
      // Unconditional: loadMore()'s own guard (loadingMore already true) prevents a second call
      // from overlapping this one, so there's never a newer in-flight loadMore whose reset this
      // could clobber - and loadingMore must clear even for a stale result, or every future
      // loadMore() call is permanently blocked by that same guard.
      dispatch({ type: "loadMoreSettled" })
    }
  }

  // A page of PAGE_SIZE short rows often doesn't overflow the results box at all, so onScroll
  // alone would never fire to pull in the next page - keep auto-loading right after each fetch
  // until either the box actually has something to scroll or there's nothing left to fetch. The
  // streak check only applies here, not to a real user scroll/ArrowDown-triggered loadMore() -
  // those are already rate-limited by human interaction, not a loop.
  useEffect(() => {
    const el = resultsBoxRef.current
    if (!el || loading || loadingMore || !hasMore || loadMoreFailed) return
    if (emptyPageStreakRef.current >= EMPTY_PAGE_STREAK_LIMIT) return
    if (el.scrollHeight <= el.clientHeight) void loadMore()
  })

  // Keeps the keyboard-selected row visible as it moves in/out of the scrollable results box.
  useEffect(() => {
    if (selectedIndex < 0) return
    resultsBoxRef.current
      ?.querySelector(`[data-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: "nearest" })
  }, [selectedIndex])

  // focusOnTypeAnywhere: a letter typed while focus is elsewhere on the page (but not inside some
  // other genuine text field) jumps into this search instead of being silently dropped. Manually
  // appends the character and preventDefault()s rather than relying on the browser's normal
  // "focus then let the keystroke land" order, since focusing the input here happens *in response
  // to* this same keydown - the character hasn't been typed into anything yet.
  useEffect(() => {
    if (!focusOnTypeAnywhere || disabled) return
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      if (!/^\p{L}$/u.test(e.key)) return
      const active = document.activeElement
      if (active === inputRef.current || (active instanceof Element && isTextEntryElement(active)))
        return
      e.preventDefault()
      inputRef.current?.focus()
      dispatch({ type: "typed", key: e.key })
    }
    document.addEventListener("keydown", handleGlobalKeyDown)
    return () => document.removeEventListener("keydown", handleGlobalKeyDown)
  }, [focusOnTypeAnywhere, disabled])

  function handleResultsScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_THRESHOLD_PX) {
      void loadMore()
    }
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || results.length === 0) return

    if (e.key === "ArrowDown") {
      e.preventDefault()
      if (selectedIndex < 0) {
        dispatch({ type: "selected", index: 0 })
      } else if (selectedIndex < results.length - 1) {
        dispatch({ type: "selected", index: selectedIndex + 1 })
      } else if (hasMore) {
        dispatch({ type: "advanceRequested" })
        void loadMore()
      } else {
        dispatch({ type: "selected", index: 0 }) // wrap back to the top
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      // Wraps to the bottom.
      dispatch({
        type: "selected",
        index: selectedIndex <= 0 ? results.length - 1 : selectedIndex - 1,
      })
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (selectedIndex < 0) {
        // First Enter only selects the top result - a second Enter is needed to actually pick it,
        // per the requested "select, then press again to confirm" keyboard flow.
        dispatch({ type: "selected", index: 0 })
      } else {
        const selected = results[selectedIndex]
        if (selected) pick(selected.id)
      }
    }
  }

  function pick(id: string) {
    onSelect(id)
    dispatch({ type: "picked" })
  }

  return (
    <div className="relative w-full">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        disabled={disabled}
        // Deliberate: this input is the sole purpose of Immichdle's guess bar and of
        // Who'sThatPerson's per-face popover (which mounts fresh every time a face box is clicked),
        // so a ready-to-type cursor on open is the expected behavior, not a startle-the-user
        // autofocus anti-pattern.
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        onChange={(e) => dispatch({ type: "queryChanged", query: e.target.value })}
        onFocus={() => {
          clearTimeout(blurCloseTimerRef.current)
          dispatch({ type: "opened" })
        }}
        onBlur={() => {
          blurCloseTimerRef.current = setTimeout(() => dispatch({ type: "closed" }), 150)
        }}
        onKeyDown={handleInputKeyDown}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listboxId}
        aria-autocomplete="list"
        // Focus stays in the input while the arrows move through the options; this tells
        // assistive tech which one is current.
        aria-activedescendant={
          open && selectedIndex >= 0 && selectedIndex < results.length
            ? `${listboxId}-${selectedIndex}`
            : undefined
        }
        className="w-full rounded-full border border-line-soft bg-surface py-3 pr-11 pl-11 text-base font-semibold text-ink shadow-card outline-none placeholder:text-faint focus:border-primary disabled:cursor-not-allowed disabled:opacity-60"
      />
      {pending && (
        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2">
          <Spinner className="h-[18px] w-[18px]" />
        </span>
      )}

      {open && query.trim() && (
        // max-h + overflow-y-auto (not overflow-hidden) - the input above always stays put and
        // fully visible; only this results list itself scrolls once there are more matches than
        // fit, same as any standard autocomplete dropdown. The max-h values below cap the box at
        // roughly 3 rows tall (row height = avatar size + py-2.5 padding, which differs at the
        // md breakpoint since PersonAvatar's avatar grows from h-10 to h-14 there) so any further
        // matches require scrolling rather than growing the dropdown indefinitely.
        <div
          ref={resultsBoxRef}
          onScroll={handleResultsScroll}
          id={listboxId}
          // A native <datalist>/<select> can't render avatar rows; this is the ARIA combobox
          // pattern.
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
          role="listbox"
          className="absolute top-full z-40 mt-2 max-h-[180px] w-full overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface shadow-card md:max-h-[228px]"
        >
          {loading ? (
            <p className="px-4 py-3 text-sm text-muted">{t("immichdle.searching")}</p>
          ) : searchError ? (
            <div className="px-4 py-3 text-sm text-muted">
              <p>{apiErrorMessage(searchError.cause) ?? t("common.error.message")}</p>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => dispatch({ type: "searchRetried" })}
                className="mt-1 font-semibold text-primary underline"
              >
                {t("common.error.retry")}
              </button>
            </div>
          ) : results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">{t("immichdle.noResults")}</p>
          ) : (
            <>
              {results.map((entry, index) => (
                <button
                  key={entry.id}
                  type="button"
                  id={`${listboxId}-${index}`}
                  data-index={index}
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
                  role="option"
                  aria-selected={index === selectedIndex}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(entry.id)}
                  onMouseEnter={() => dispatch({ type: "selected", index })}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover-tint ${
                    index === selectedIndex ? "bg-hover-tint" : ""
                  }`}
                >
                  <PersonAvatar src={thumbnailUrl(entry.id)} alt={entry.name} />
                  <span className="truncate font-semibold text-ink">{entry.name}</span>
                </button>
              ))}
              {loadingMore && (
                <p className="px-4 py-2 text-sm text-muted">{t("immichdle.searching")}</p>
              )}
              {loadMoreFailed && !loadingMore && (
                <p className="px-4 py-2 text-sm text-muted">
                  {t("common.loadMoreFailed")}{" "}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void loadMore({ retry: true })}
                    className="font-semibold text-primary underline"
                  >
                    {t("common.error.retry")}
                  </button>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
