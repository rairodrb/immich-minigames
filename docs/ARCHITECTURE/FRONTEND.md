# Frontend

React 19 + Vite + TypeScript + Tailwind 4 + Axios + TanStack Query + react-i18next + MapLibre GL, in `frontend/src/`.
Dev: `npm run dev`. Typecheck: `npx tsc -b`. Lint: `npx oxlint`. Both clean as of 2026-08-20.

## Routing

`App.tsx` builds a data router (`createBrowserRouter`, rendered by `RouterProvider` inside
`QueryClientProvider > ThemeProvider`). Every route hangs off one root layout route (`RootLayout`:
`RouteErrorBoundary > AuthProvider > Suspense > Outlet`, plus `OfflineBanner` and the deferred
service-worker update), with `RootRouteError` as its `errorElement`. A data router is what
`useBlocker` needs; see "Back navigation" below.

| Route | Component |
|---|---|
| `/` | `MainMenu` |
| `/login`, `/signup`, `/profile`, `/profile/edit` | auth pages |
| `/admin` | `AdminPage` (redirects non-admins) |
| `/admin/reports` | `AdminReportsPage` (redirects non-admins) - the metadata-report review panel (roadmap #N) |
| `/:gameType/:mode` | `GameRoute` → looks up `GAME_CATALOG`, renders that mode's component |
| `/:gameType/:mode/leaderboard` | `LeaderboardPage` |
| `/daily/:gameType/:mode/leaderboard` | `DailyLeaderboardPage` — one day's board instead of a rolling window |
| `/:gameType/:mode/game/:gameId/rounds` | `RoundsPage` — post-game "Ver rondas"/"Ver juego" review (roadmap #10, see below) |

`games/catalog.ts` is the frontend's registry of playable game/modes and is **hand-mirrored** from
the backend's `games/registry.py`. An unknown `:gameType/:mode` bounces to `/` rather than 404ing.
Game components only take `{ daily }`: titles, cover and whether a rounds view exists are read from
the catalog by the shared screens themselves (`useCatalogEntry()`, keyed off the route). The catalog
imports every game component lazily, so a game module importing it back is no static cycle. Both
routes `key` the game component by `gameType/mode`, since two modes of one game share a component.

Both leaderboard pages are a filter (time window or day) inside `menu/LeaderboardLayout.tsx`, around
the same `menu/LeaderboardBoard.tsx`. A daily Immichdle board also names the day's person/album
(`menu/DailyAnswer.tsx`), which the backend only sends once it no longer spoils it. They share the
`[‹] game [›]` / `[‹] mode [›]` header built by
`menu/LeaderboardTitleNav.tsx` on top of `menu/leaderboardNav.ts` (roadmap #k). Two independent
rings, both wrapping: the outer one walks categories (a `daily` pseudo-category first, then
`GAME_CATALOG` in menu order), the inner one walks that category's modes, and crossing categories
lands on the destination's first mode. The daily category's members come from `GET /daily` rather
than the catalog, because the rotation is admin-configurable at runtime — which is why the *normal*
leaderboard fetches daily status too (it needs to know whether "Daily" is in the ring at all).
Arrows `navigate(..., { replace: true })`, so cycling doesn't pile up history behind the page.

**Back navigation.** Every "Volver" goes through `src/useGoBack.ts`: `navigate(-1)` when the
history entry came from inside the app, else `navigate(fallback, { replace: true })` (a deep link or
a fresh tab). So menu → game → Volver leaves `[menu]`, not `[menu, game, menu]`, and the system back
button never walks back into a game already left. Header `<Link>`s (Settings, Admin) keep their
real `href` (open in new tab) but call `goBack` on a plain click. Navigations that follow an action
(register, logout, the next daily) use `replace`. Mid-round, `GuardedBackButton` registers a
`useBlocker`: leaving to another path by *any* means (system back included) shows the same
`ConfirmExitModal` as the on-screen button; `/login` passes untouched, since a session expiring
must never be blocked.

Finishing a daily opens a follow-up modal ~1.5s later (roadmap #l): `menu/DailyFollowUpModal.tsx`
lists the day's still-open dailies (`menu/dailyFollowUp.ts`'s `pendingDailyModes`, which counts a
mode left mid-game as pending) so the player can jump straight into the next one — or, once none
are left, shows the combined "share all results" text (`menu/dailyShareAll.ts`, shared with
`DailySection`'s own share button). The signal that a daily *just* finished travels by context
(`games/shared/dailyFinishedContext.ts`): `useGameSession` raises it on the transition to the
finished screen, and only from `markDailyFinished` — re-opening an already-played daily hydrates
through a different path and stays quiet. `menu/DailyGameRoute.tsx` provides the context and owns
the modal, since it outlives the game component while the modal jumps from one daily to the next
(the route stays mounted; the `key` swaps the game underneath).

## API layer

`api/client.ts` is a single axios instance with `baseURL: "/api/v1"` and a 10s timeout. The httpOnly
session cookie rides along with every request automatically; no header wiring needed.

**Everything is same-origin**: Vite proxies `/api` in dev, nginx proxies it in prod. That is why
there is no CORS config anywhere and why the httpOnly session cookie just works with no
`withCredentials`.

`api/types/schema.d.ts` is **generated** from the backend's OpenAPI schema (`npm run gen:api`, which
runs `backend/src/scripts/export_openapi.py` and `openapi-typescript`); never edit it by hand. The
other `api/types/*.ts` modules only give its schemas their usual names (`export type GameOut =
Schemas["GameOut"]`) plus frontend-only additions (`GameType`/`Mode` constants, `received_at`). After
changing a backend DTO, rerun `gen:api` - CI regenerates it and fails if the committed copy is stale.
`catalog.ts` vs `games/registry.py` is still hand-mirrored.

**Server state goes through TanStack Query.** `api/queryClient.ts` holds the one `QueryClient` (module
level, so plain functions can write to it too) and every query key (`queryKeys`). Its defaults keep
the model "show what's cached now, always ask again": `staleTime: 0`, `gcTime: Infinity`, no silent
retries (every screen has its own retry button), no refetch on window focus. Two helpers on top:
`setQueryDataNow` for optimistic writes after the player's own action (finished a daily, beat a
record) - it cancels a fetch for that key still in flight first, since that answer predates the
change and would otherwise overwrite it - and `resetAllQueries`, which `AuthProvider` calls on every
session change so nothing cached for one account is ever shown to the next. Paginated admin lists
use `useInfiniteQuery` behind `admin/useInfiniteAdminList.ts`. Thumbnails are the one exception:
`games/shared/thumbnailQueue.ts` keeps its own cache, since its entries are object URLs that have to
be revoked on eviction, a lifecycle a query cache doesn't model.

## Game state machines

Each game's top-level `*Game.tsx` owns its screen state machine:
`idle → playing → finished | error`, plus a per-round phase `guessing → submitting → revealed`.

**`games/shared/useRoundGame.ts`** encapsulates that machine for the "one picker per round,
auto-advance after a reveal hold" shape. Geoguessr, Dateguessr and Who'sThatPerson use it for their
fixed-N-rounds games; Timeline uses the same hook for its infinite streak (no `total_rounds` —
`finished` alone, driven by the backend, is what ends it) — the hook itself doesn't care whether the
round count is fixed or open-ended. The component keeps only its own guess-input state. It handles:

- **Re-entrancy guards** (`startInFlightRef`, `guessInFlightRef`) — a double-click can fire two
  handlers before React re-renders, so state alone cannot prevent a duplicate request.
- **Request tokens** (`requestTokenRef`) — bumped on every start/guess and on Back, so a late
  response for a superseded request is discarded.
- **Reveal hold** — a timer that auto-advances to the next round (or the finished screen) after
  `revealHoldMs`, with no explicit "next" click.

It also exposes `answeredRounds` (rebuilt from the GameOut on resume), from which Who'sThatPerson
derives its "N of 15 people" progress in render instead of accumulating it.

A callback read from an effect or from a listener an effect attached is an Effect Event
(`useEffectEvent`), never a ref mirrored during render. The one remaining mirror is
`useRoundGame`'s `onNewRound`, called after an `await` in start/resume, where Effect Events aren't
allowed.

> MoreOrLess and Immichdle predate the hook and reimplement the same three mechanisms inline.

The idle / error / finished screens (plus the blank beat while a daily's "already played today?"
check is in flight) are one shared shell, `GameScreens.tsx`'s `SessionScreens`: every game renders
it whenever it isn't playing and only owns its playing screen. Where several state fields always
change together they live in one reducer: `useRoundGame` (game/round/pending next round/phase),
Trivium's question reveal (`triviumRevealReducer.ts`), MoreOrLess's guess→count-up→slide sequence
(`moreOrLessRoundReducer.ts`), Timeline's reveal fly-in (`timelineFlyReducer.ts`) - each pure and
unit-tested.

Persondle and Albumdle are two modes of one game, so they share one component: `ImmichdleGame.tsx`
picks a per-mode config (round guard, reveal target, guess body, search input) from the route, and
`GuessTable`/`AnimatedGuessRow` render either mode from a `GuessTableSpec` (`guessTableSpecs.tsx`:
the columns, each rendered static / as the target row / animated, plus the entity thumbnail).

The finished screen says "New record!" when `useGameSession`'s `newRecord` is set (only when a
previous record existed and this game beat it), and the idle screen shows the player's best score
from the records query. When a request fails, `useGameSession` keeps a `failure` kind
(`api/errors.ts`'s `failureKind`: offline / server unreachable / rate limited / server error) and
`ErrorScreen` picks its message from it.

While anything loads at route or session level (lazy chunks, the auth check, a daily's status
check, the rounds page), `games/shared/LoadingScreen.tsx` shows: a full-height screen whose spinner
appears only after 300 ms, so fast loads don't flash one.

Reveal-hold durations differ on purpose: MoreOrLess 1400ms, Geoguessr/Dateguessr 2400ms (the map's
own 600ms `fitBounds` animation plus reading two numbers), Who'sThatPerson 2800ms (several faces to
read at once), Timeline 2200ms (its own ~500ms fly-in animation plus reading the result).

## Rounds review (roadmap #10)

`games/rounds/RoundsPage.tsx` loads `GET /games/{id}` and hands it to that mode's own review
component, chosen from `catalog.ts`'s `roundsComponent` (mirroring how `GameRoute` picks
`component`). A daily's review also gets `DailyPlayerPicker`, which swaps in the game of anyone else on that day's
board; the daily leaderboard's rows link here too. Two visual families, both driven by `CatalogMode.roundsLayout`:

- **`"list"`** (default, unset — MoreOrLess, Immichdle): wrapped in `games/rounds/RoundsShell.tsx`,
  a normal padded/scrolling page (back button, title, final score).
- **`"fullscreen"`** (Geoguessr, Dateguessr, Who'sThatPerson, Timeline): `RoundsShell` is skipped
  entirely — `MapPicker`/`TimelineRuler`/`AssetPhoto` are all `position: fixed`, full-viewport
  components that don't belong inside a padded scrolling shell, and each `<XxxRounds>` owns its
  whole screen the same way the live `*Game.tsx` components already do (their own `BackButton`). The
  first three step through one round at a time via `games/rounds/RoundStepper.tsx` — an interactive
  `RoundBadge` with prev/next arrows — in the same top-center slot `RoundBadge` uses during play.
  `TimelineRounds.tsx` is the odd one out here: the owner explicitly asked for the *whole* final
  board at once instead of a stepper, so it reuses
  `TimelineTrack.tsx` read-only rather than `RoundStepper` — same "fullscreen, no `RoundsShell`"
  family, different internal shape.

`games/shared/EntryOptionsMenu.tsx` (a "⋯" trigger + popover) is the shared per-entity actions menu
everywhere it appears — `games/shared/ImmichLink.tsx` ("Ver en Immich") and, since roadmap #N,
`games/shared/ReportMenuItem.tsx` ("Reportar", opening `ReportModal.tsx`). Its popover is
positioned `fixed` from the trigger's own `getBoundingClientRect()` rather than `absolute` relative
to the trigger — Immichdle's `GuessTable` needs it inside an `overflow-x-auto` container, and a
mismatched-axis `overflow` (one axis non-`visible`, e.g. `overflow-x-auto`) computes the other axis
to `auto` too, silently clipping an `absolute` popover that spills past the table's box. `fixed`
ignores ancestor overflow clipping entirely.

Every modal is `games/shared/Modal.tsx`: a native `<dialog>` opened with `showModal()`. The browser
puts it in the top layer, so no ancestor's stacking context or overflow can trap it - `ReportModal`
opens from inside `Timeline/TimelineCard.tsx`'s `absolute` + `z-index`ed badge overlay and still
paints over everything, without a portal. It also makes the page behind inert, keeps Tab inside,
gives `role="dialog"`/`aria-modal`, and returns focus to the opener on close. Escape and a press that
starts *and* ends on the backdrop close it; `ModalTitle` names it. It stops clicks and keys at its
root because React's synthetic events bubble along the component tree, not the DOM.

Popovers (`EntryOptionsMenu`, `SettingInfo`, `FaceGuessPopover`) share
`games/shared/useDismissable.ts`: outside press, Escape and (for `fixed` popovers) scroll close
them - except while a modal opened from inside the popover is up, since closing the popover would
unmount it. `MapPicker`'s mobile tap-outside-to-collapse stays on its own `click` listener.

Modals can appear with a subtle entrance (`Modal`'s `animated`): the backdrop fades in
(`modal-backdrop-in`) while the card rises the last 12px into place (`modal-card-in`), both
`@keyframes` in `index.css`. Used by `menu/DailyFollowUpModal.tsx` and
`games/shared/ShareModal.tsx`; the rest appear instantly.

`ImmichLink` itself renders `null` whenever `useImmichLinks()` (`api/config.ts`) has no
`IMMICH_EXTERNAL_URL`/`IMMICH_SERVER_URL` to build a link from (a single, module-scope-cached
`GET /config` shared by every mounted `ImmichLink` on a page) — every call site is written with no
conditional of its own around it.

## Main navigation

`menu/NavLayout.tsx` is the layout route around every page that isn't a game (menu, leaderboards,
profile, settings, admin): a bottom bar on phones, an icon rail from `md:` and a sidebar from `lg:`.
Games, with their start/finished/review screens, sit outside it because they use the whole screen and
float controls at its edges. A new section is one more item there plus its paths in
`menu/navItems.ts`.

Its size is two CSS variables, `--nav-left` and `--nav-bottom` (`nav-shell` in `index.css`). A page
inside it uses `min-h-page` instead of `min-h-dvh`, and the `edge-*` utilities already clear it.

## Design system

`index.css`'s `@theme` block is the single source of design tokens. The primary
(`oklch(0.48 0.16 265)`) is Immich's actual brand indigo `#4250af`, verified against a running
Immich instance — not an arbitrary pick.

Token families: `--color-app-bg`/`--color-surface`; `--color-primary(-hover)`;
`--color-danger(-hover)`; `--color-clue-match/close/miss`; `--color-badge-bg/label/value`;
`--color-line-strong/line/line-soft`; `--color-ink/body/muted/faint`; `--color-hover-tint`,
`--color-count-bg`, `--color-placeholder-a/b`; `--color-map-bg/water/land`;
`--color-reveal-actual` (the true answer's marker on Geoguessr's map and Dateguessr's ruler);
`--shadow-card`.

Icons are `games/shared/icons.tsx`: one component per glyph on a shared 24x24 grid, drawn in
`currentColor`, `aria-hidden` (the control holding one carries the accessible name). The only
`<svg>` left elsewhere are `Spinner` and `ClueCell`'s background illustration.

**Dark mode** is a `.dark` class on `<html>` that redefines those same variables — un-layered, so it
wins over Tailwind's `@layer theme` output. This is why **no `dark:` variants appear anywhere in the
app**: every utility already resolves through a variable. It is a lightened/desaturated primary, not
a lightness flip, because dark indigo has poor contrast on near-black.

The initial class is set by an inline script in `index.html` before first paint, so there is no
flash of the wrong theme; `ThemeProvider` only *observes* what that script decided for the initial
render.

Two deliberate exceptions to the token system: `--color-blackout` is fixed in both themes
(Who'sThatPerson's face boxes hide a face, they are not a themed surface), and MapLibre needs
literal hex in its style JSON (and its markers a literal color), so `mapStyle.ts` keeps hand-synced
constants.

> The system is well-disciplined but not universally applied — raw Tailwind palette colors
> (`text-rose-600`, `text-emerald-600`) appear in several files for error/success/incorrect
> states, with no dark-mode variant.

## Responsive conventions

**One component tree per screen, not separate mobile components.** Tailwind's `md:` (768px)
switches layout. `MoreOrLessGame` is the reference: stacked/full-width/no-scroll below `md:`,
side-by-side/fixed-width at and above.

When an animation depends on the breakpoint, **measure the real element at trigger time** rather
than hardcoding a pixel constant that only holds at one width — see MoreOrLess's slide transition
using a ref + `offsetWidth`/`offsetHeight`. (Known limitation: the axis is captured once when the
animation starts, so rotating the phone mid-transition can use the stale axis for that one slide.
Documented in ROADMAP.md as not worth fixing.)

**Fixed-height screens size their flexible piece by the space actually left over, not by viewport
guesses.** Trivium (`games/Trivium/TriviumBoard.tsx`, shared by the live game and its "Ver juego"
review) has to fit media, question, timer and four alternatives into `h-dvh` with no scroll. Its
rule: the alternatives and the question text never shrink, and the media takes the rest, up to a
cap. The asset photo is an `aspect-square` box that flex-shrinks in height (letterboxing). The
round face sits in a `container-type: size` slot and is the largest circle that fits it
(`min(100cqw, 100cqh)`). Alternative heights and font sizes scale with `dvh` (never `vh`, which on
mobile is taller than the visible area while the URL bar shows). The one layout switch beyond
`md:` is the `short-wide` custom variant in `index.css` (short *and* landscape - a laptop window
dragged short, a phone or tablet sideways), where the card becomes a row with the media beside
the question.

The in-game chrome is `fixed`-positioned and floats over the content rather than sitting in flow —
`BackButton` top-left, `RoundBadge` top-center, `ScoreBadge` top-right, the confirm button
bottom-left. On mobile this frees the vertical space the cards need for the no-scroll budget.

> Those three top badges can collide on screens narrower than ~360px, and Geoguessr's confirm
> button overlaps the expanded map on mobile.

Safe areas: `viewport-fit=cover` in the viewport meta, `pt-[env(safe-area-inset-top)]` on headers,
and an `html` background gradient so iOS overscroll rubber-banding reveals matching colors rather
than a bare canvas (`overscroll-behavior-y: contain` keeps the bounce but stops pull-to-refresh
mid-game). The floating in-game chrome is placed with the `edge-top`/`edge-bottom`/`edge-left`/
`edge-right` utilities (`index.css`): 18px from the edge, 28px top/bottom and 40px sides from `md:`,
plus that side's `env(safe-area-inset-*)`. Dateguessr's ruler and Timeline's track add the bottom
inset to their own height (filled with the surface color), and everything positioned above them
adds it too. Full-height pages use `min-h-dvh`, never `min-h-screen`.

**Accessibility and motion.** A global `:focus-visible` ring (primary color) lives in `index.css`'s
base layer; `Switch` shows it on its visible pill. Dateguessr's ruler is a keyboard `role="slider"`
(arrows ±1 day, Shift ±1 year, PageUp/PageDown ±30 days, `+`/`-` zoom); Timeline's insertion gaps
carry a positional `aria-label` and `aria-pressed`; the search combobox tracks the highlighted
option with `aria-activedescendant`. Small controls reach 44px hit areas through an invisible
`::before`, not a bigger visual size. With reduced motion (the settings page's choice, or the OS's; see `src/motion.ts`), `index.css` cuts every
animation and transition to 1ms (not 0, so the `animationend`/`transitionend` the game flow waits
on still fire). Spinners and anything marked `data-essential-motion` (Trivium's countdown) are
exempt. JS-driven motion (count-ups, the map camera, the ruler's animations, Timeline's scroll)
checks `src/motion.ts` and jumps to its end state.

**Number and date formatting.** Translations format their own numbers and dates with i18next's
formatters (`{{score, number}}`, one decimal for km and seconds, `datetime` for the share-text
day). Callers pass raw numbers and `Date`s, never preformatted strings. Outside a translation,
`src/format.ts` (`formatNumber`, `formatIsoDate` in UTC) does the same.

## Notable components

**`games/shared/AssetPhoto.tsx`** — fullscreen `object-contain` photo with wheel-zoom and
pointer/pinch pan. Computes the "fit box" (where the image's pixels actually render inside the
letterboxed container) and exposes an `overlay` slot positioned to exactly match it, so overlaid
content stays pixel-aligned at any zoom/pan. Wheel is attached natively (`{ passive: false }`)
because React's synthetic `onWheel` is passive and `preventDefault()` there silently no-ops.

**`games/WhosThatPerson/IncognitoPhoto.tsx`** — face boxes as percentage rects over that overlay,
expanded 15% for difficulty, floored at 44px via CSS `max()` and re-centered so small boxes stay
tappable. The guess popover is portaled to `<body>` so it escapes the photo's zoom transform, and
positioned from the box's measured viewport rect, clamped to stay on-screen. Contains a documented
iOS Safari workaround (scroll reset on unmount) for the keyboard leaving stale touch hit-regions.

**`games/shared/EntitySearchInput.tsx`** — debounced (400ms), paginated (5/page) autocomplete
over people or albums, with full keyboard navigation, infinite scroll, and an auto-load loop for
when a short page doesn't overflow the box; its dropdown state is one reducer
(`entitySearchReducer.ts`). `PersonSearchInput` (Immichdle, Who'sThatPerson, both skin pickers) and
`Immichdle/AlbumSearchInput` are thin wrappers that pick the search endpoint, thumbnail and
placeholder.

> Its search effect depends on the `excludeIds` **Set by reference**, so callers keep it stable.

**`games/Guessr/GuessrGameScreen.tsx` / `GuessrRoundsScreen.tsx`** — the play and review screens every
Guessr mode shares; a mode's own `*Game.tsx`/`*Rounds.tsx` only holds its picks and renders its
picker (map, ruler or, in Fullguessr, both: the map hangs above the ruler's zoom buttons).

**`games/Guessr/MapPicker.tsx`** — MapLibre map, collapsed to a corner thumbnail and expanded on
hover (desktop) / tap (mobile). Remounts entirely on theme change because MapLibre style JSON cannot
take `var()`. When a reveal clears (a new round), it jumps back to the whole-world view instead of
staying zoomed in on the last answer; Dateguessr's ruler does the same, returning to its default
zoom around today. Its click handler is an Effect Event, so the listener attaches once and still reads
the latest props.

**`games/Guessr/timeMath.ts`** — all date math goes through an integer "day index" (days since
epoch via `Date.UTC`) rather than `Date` objects, sidestepping the
local-calendar-day-shifts-by-one-through-UTC pitfall. Immichdle's `ClueCell` guards the same trap by
formatting with `timeZone: "UTC"`.

**`admin/AdminWorkersSection.tsx`** (roadmap #15) — the embedding-cache admin panel: coverage
counters and "process missing"/"reprocess all" buttons for Persondle's face-similarity cache and
Albumdle's similarity cache, backed by `backend/src/services/embedding_jobs.py`'s single
background job. It repolls roughly every second *while a job is running* to drive its progress
bar, via the query's `refetchInterval`, which returns `false` - stopping the polling, not just
skipping work - the moment a poll reports the job is no longer `"running"`. Polls never overlap, so
an older status can't land after a newer one. Pure formatting/decision logic (`jobProgressPercent`,
`isJobRunning`, ...) is split into `admin/embeddingWorkerFormat.ts`, kept free of React/fetch so it's
testable without jsdom (same split `games/shared/dailyShareText.ts` uses for its own share-text
formatting).

## PWA & push notifications (roadmap #O)

Installable app shell, an offline-capable cache, and opt-in Web Push - three features sharing one
piece of machinery (the service worker), built in that order since each is usable on its own and
the last one needs the first two already in place.

**Installability**: `public/manifest.webmanifest` (hand-written, not `vite-plugin-pwa`-generated -
its icon set is deliberate, see below) plus `index.html`'s `<link rel="manifest">`/
`<link rel="apple-touch-icon">`/theme-color `<meta>` pair (light/dark, media-queried). Icons are
baked onto a **solid** background (`--color-surface` light), not the logo's own transparent one -
iOS/Android compose a transparent icon inconsistently, and there's no standard mechanism at all for
a native-style light/dark/tinted icon trio on installed web apps (checked as of writing; only
`purpose: "monochrome"` exists, declared for whenever Android PWA theming catches up to it).

**Caching**: `vite-plugin-pwa` in `injectManifest` mode (not `generateSW` - the per-route caching
strategies below and the push handlers need real code, that mode only takes a glob list) builds
`src/sw.ts` into the served service worker; `src/pwa/register.ts` registers it itself
(`injectRegister: false`) behind the three-way feature-detect a self-hosted install actually needs
(`serviceWorker` in `navigator` implies a secure context; `PushManager` in `window`, absent on iOS
Safari until added to the home screen; `Notification.permission`). Routes, by strategy:

| Route | Strategy | Why |
|---|---|---|
| Hashed `assets/**` | Precached (`self.__WB_MANIFEST`) | Content-addressed, safe to cache forever. |
| Navigations | Network-first, single cache key | Every client-routed path serves the same `index.html`, so one entry (not one per visited path) covers all of them offline; network-first so a new deploy is seen immediately when online. |
| `logo.svg`/icons/`covers/*` | Stale-while-revalidate | Fixed names, no hash - a cache-first policy would never see an update. |
| Thumbnail proxies | Cache-first, `ExpirationPlugin(maxEntries: 300)`, 6 s timeout on the response headers only | `games/shared/thumbnailQueue.ts`'s own in-memory cache (LRU, 200 object URLs, revoked on eviction/replacement) already dedupes/limits concurrency within a session; this is what survives a reload. The timeout never cuts a download already in progress - a slow but steady ~1440px preview would otherwise restart from zero on every retry. |
| `/api/v1/config` | Stale-while-revalidate | Static, rarely changes. |
| Everything else under `/api/` | Not cached | Live, per-user data - TanStack Query's in-memory cache (`api/queryClient.ts`) is where "serve stale while refetching" belongs for anything that must not survive a logout on disk. |

Auto-update is deliberate and un-prompted, but deferred: `sw.ts` does **not** call `skipWaiting()` on
its own - a new deploy's worker installs and stays `waiting` while the old one keeps serving its
precache, so a tab mid-game can still `import()` every chunk it references. `register.ts`'s
`applyPendingUpdate()` posts `SKIP_WAITING` (`src/pwa/messages.ts`) to the waiting worker only at
moments where a reload can't interrupt a round - page load, any route change
(`pwa/useApplyUpdateOnNavigate.ts`, mounted in `App.tsx`) and the app going to the background
(`visibilitychange` → hidden) - and reloads on the `controllerchange` that follows. The reload is
not optional: every game chunk is its own dynamic `import()`, and once the new worker activates
it cleans up the old precache, so a tab left on the old bundle would otherwise resolve a chunk
hash that no longer exists (`Failed to fetch dynamically imported module`). A tab whose worker was
activated by *another* tab doesn't reload immediately either; it waits for its own next safe moment.
Logout clears the one cache holding anything account-scoped (`caches.delete("minigames-api-v1")`, see `src/pwa/clearApiCache.ts`) - Cache
Storage is per-origin, not per-session, so without this a shared browser would keep serving
account A's thumbnails to account B after they log in.

**Install button and share sheet**: Chromium fires `beforeinstallprompt` once, early;
`pwa/installPrompt.ts` captures it from `main.tsx` and Settings shows an "Install" card only while a
captured prompt exists (never on Safari/Firefox, or once installed). Daily result sharing tries the
OS share sheet first on touch devices (`games/shared/nativeShare.ts`). If there is no share sheet,
or the browser refuses it (the click's activation can expire while the text is fetched), it falls
back to `ShareModal`'s copyable textbox.

**Push notifications**: `src/pwa/push.ts` (permission, subscribe/unsubscribe,
`urlBase64ToUint8Array` for the VAPID key) and `useNotificationSettings.ts` (the hook backing
`settings/NotificationsCard.tsx` - a `Switch` per toggle, matching `admin/AdminGameRow.tsx`'s
`StreakScoringToggle`, both now built on the shared `games/shared/Switch.tsx`). The card renders
nothing at all when `GET /config`'s `push_public_key` is `null` (push not configured
server-side - see `docs/ARCHITECTURE/BACKEND.md` § Push notifications); when it's configured but
the browser can't (no secure context, no `PushManager`, permission denied), it renders disabled
with an explanatory note instead. `sw.ts`'s `push`/`notificationclick` handlers stay deliberately
dumb - they just render whatever `{title, body, url, tag}` the backend composed and focus/open
`url` on click - so a future fifth notification never needs a service worker
version every installed device has to pick up on its own.

**History**: `url` is `/notifications#<id>`, the page (`src/notifications/`) that lists what the
account was sent with its full detail. It renders structured data in the current UI language, so a new
kind needs a case in `NotificationCard.tsx`; an unknown one is skipped. Opening the page marks
everything as read, which clears the count on `NavLayout`'s bell. It fills up with push off too: the
settings card is only about pushes.

## i18n

react-i18next, English, Spanish, French and German, 391 keys each, complete in all four. The
language list lives in `i18n/languages.ts` (`SUPPORTED_LANGUAGES`, `asLanguage()`), apart from
`i18n/index.ts` so it can be imported without i18next's setup; switching goes through
`setLanguage()`, which loads the bundle before changing. Language names in the picker are
deliberately **not** translated — a language's own name shouldn't change
based on the active language, matching how browsers and OSes do it.

Note that backend error `detail` strings are surfaced raw to the user by `api/errors.ts` and are
English-only regardless of the selected language.
