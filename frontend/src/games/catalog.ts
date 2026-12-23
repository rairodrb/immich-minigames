import type { ComponentType } from "react"
import { useParams } from "react-router-dom"

import { lazyNamed } from "../lazyNamed"

import type { GameOut } from "../api/types/common"
import { GameType, Mode } from "../api/types/common"

// Every game/rounds component is lazy-loaded - this is what
// keeps maplibre-gl (Geoguessr's map, ~1 MB minified) and the other 5 games out of the initial
// bundle, since this catalog is imported eagerly from the app's entry routes. Callers that render
// `component`/`roundsComponent` need a <Suspense> boundary above them (see menu/GameRoute.tsx,
// menu/DailyGameRoute.tsx, games/rounds/RoundsPage.tsx).
const DateguessrGame = lazyNamed(() => import("./Guessr/DateguessrGame"), "DateguessrGame")
const DateguessrRounds = lazyNamed(() => import("./Guessr/DateguessrRounds"), "DateguessrRounds")
const FullguessrGame = lazyNamed(() => import("./Guessr/FullguessrGame"), "FullguessrGame")
const FullguessrRounds = lazyNamed(() => import("./Guessr/FullguessrRounds"), "FullguessrRounds")
const GeoguessrGame = lazyNamed(() => import("./Guessr/GeoguessrGame"), "GeoguessrGame")
const GeoguessrRounds = lazyNamed(() => import("./Guessr/GeoguessrRounds"), "GeoguessrRounds")
const ImmichdleGame = lazyNamed(() => import("./Immichdle/ImmichdleGame"), "ImmichdleGame")
const ImmichdleRounds = lazyNamed(() => import("./Immichdle/ImmichdleRounds"), "ImmichdleRounds")
const AlbumdleRounds = lazyNamed(() => import("./Immichdle/AlbumdleRounds"), "AlbumdleRounds")
const MoreOrLessGame = lazyNamed(() => import("./MoreOrLess/MoreOrLessGame"), "MoreOrLessGame")
const MoreOrLessRounds = lazyNamed(
  () => import("./MoreOrLess/MoreOrLessRounds"),
  "MoreOrLessRounds",
)
const TimelineGame = lazyNamed(() => import("./Timeline/TimelineGame"), "TimelineGame")
const TimelineRounds = lazyNamed(() => import("./Timeline/TimelineRounds"), "TimelineRounds")
const WhosThatPersonGame = lazyNamed(
  () => import("./WhosThatPerson/WhosThatPersonGame"),
  "WhosThatPersonGame",
)
const WhosThatPersonRounds = lazyNamed(
  () => import("./WhosThatPerson/WhosThatPersonRounds"),
  "WhosThatPersonRounds",
)
const TriviumGame = lazyNamed(() => import("./Trivium/TriviumGame"), "TriviumGame")
const TriviumRounds = lazyNamed(() => import("./Trivium/TriviumRounds"), "TriviumRounds")

// Mirrors backend/src/games/registry.py's DEFINITIONS by hand. Add an entry here whenever a
// new game/mode is wired up on the backend, so it shows up on the main menu.

// Every <Name>Game component takes this same prop shape. Everything else a game screen needs from
// its catalog entry (titles, cover, whether it has a rounds view) it looks up itself from the
// route - see useCatalogEntry below.
export interface GameComponentProps {
  // True when this instance is playing today's daily challenge (resolved by
  // menu/DailyGameRoute.tsx from the /daily/:gameType/:mode route) instead of a normal game.
  // Threaded into useRoundGame's `daily` config - see that hook for what changes.
  daily?: boolean
}

export interface RoundsComponentProps {
  game: GameOut
  onBack?: () => void
}

export interface CatalogMode {
  // No `gameType` here - a mode is always reached through its parent CatalogGame (see
  // findCatalogMode / GameSection), so the parent's gameType is used instead of repeating it.
  mode: string
  modeTitleKey: string
  component: ComponentType<GameComponentProps>
  // Cover shown on the mode's card in the main menu and on its idle screen. Optional - ModeCard
  // falls back to the plain bg-primary block and IdleScreen just skips the image if omitted, for
  // any future game/mode added before its art is ready.
  coverUrl?: string
  // Which component reviews a finished game of this mode (games/rounds/RoundsPage.tsx).
  // Every mode has one today, but stays optional so a future new game/mode can land before its
  // rounds review is built (same reasoning as coverUrl above) - GameScreens.tsx's FinishedScreen
  // only shows its "Ver rondas" button once a mode has one registered here.
  roundsComponent?: ComponentType<RoundsComponentProps>
  // Which of the two visual families that roundsComponent belongs to - "list"
  // (default, unset) is a normal scrolling page wrapped in RoundsShell (MoreOrLess, Immichdle);
  // "fullscreen" (Guessr, Who'sThatPerson) skips RoundsShell entirely and lets the
  // component own the whole viewport itself, the same way *Game.tsx already does - RoundsShell is
  // a padded, scrolling, min-h-dvh column, and MapPicker/TimelineRuler/AssetPhoto are fixed
  // full-viewport components that don't belong inside one (see RoundsPage.tsx).
  roundsLayout?: "list" | "fullscreen"
}

export interface CatalogGame {
  gameType: string
  gameTitleKey: string
  modes: CatalogMode[]
}

export const GAME_CATALOG: CatalogGame[] = [
  {
    gameType: GameType.MoreOrLess,
    gameTitleKey: "moreOrLess.title",
    modes: [
      {
        mode: Mode.PersonAssets,
        modeTitleKey: "moreOrLess.modes.personAssets",
        component: MoreOrLessGame,
        coverUrl: "/covers/more-or-less.webp",
        roundsComponent: MoreOrLessRounds,
      },
      {
        // Same component as personAssets - it reads its mode from the URL and swaps only the data
        // source (albums) and thumbnail endpoint. See MoreOrLessGame's MODE_CONFIG.
        mode: Mode.AlbumAssets,
        modeTitleKey: "moreOrLess.modes.albumAssets",
        component: MoreOrLessGame,
        coverUrl: "/covers/more-or-less-albums.webp",
        roundsComponent: MoreOrLessRounds,
      },
      {
        // Same component again - swaps its data source to birth dates (MODE_CONFIG's valueKind
        // "date").
        mode: Mode.PersonBirthDate,
        modeTitleKey: "moreOrLess.modes.personBirthDate",
        component: MoreOrLessGame,
        coverUrl: "/covers/more-or-less-birthdate.webp",
        roundsComponent: MoreOrLessRounds,
      },
    ],
  },
  {
    gameType: GameType.Guessr,
    gameTitleKey: "guessr.title",
    modes: [
      {
        mode: Mode.Geoguessr,
        modeTitleKey: "guessr.modes.geoguessr",
        component: GeoguessrGame,
        coverUrl: "/covers/geoguessr.webp",
        roundsComponent: GeoguessrRounds,
        roundsLayout: "fullscreen",
      },
      {
        mode: Mode.Dateguessr,
        modeTitleKey: "guessr.modes.dateguessr",
        component: DateguessrGame,
        coverUrl: "/covers/dateguessr.webp",
        roundsComponent: DateguessrRounds,
        roundsLayout: "fullscreen",
      },
      {
        mode: Mode.Fullguessr,
        modeTitleKey: "guessr.modes.fullguessr",
        component: FullguessrGame,
        coverUrl: "/covers/fullguessr.webp",
        roundsComponent: FullguessrRounds,
        roundsLayout: "fullscreen",
      },
    ],
  },
  {
    gameType: GameType.Immichdle,
    gameTitleKey: "immichdle.title",
    modes: [
      {
        mode: Mode.Person,
        modeTitleKey: "immichdle.modes.person",
        component: ImmichdleGame,
        coverUrl: "/covers/persondle.webp",
        roundsComponent: ImmichdleRounds,
      },
      {
        mode: Mode.Album,
        modeTitleKey: "immichdle.modes.album",
        component: ImmichdleGame,
        coverUrl: "/covers/albumdle.webp",
        roundsComponent: AlbumdleRounds,
      },
    ],
  },
  {
    gameType: GameType.WhosThatPerson,
    gameTitleKey: "whosThatPerson.title",
    modes: [
      {
        mode: Mode.NamedFaces,
        modeTitleKey: "whosThatPerson.modes.namedFaces",
        component: WhosThatPersonGame,
        coverUrl: "/covers/whos-that-person.webp",
        roundsComponent: WhosThatPersonRounds,
        roundsLayout: "fullscreen",
      },
    ],
  },
  {
    gameType: GameType.Timeline,
    gameTitleKey: "timeline.title",
    modes: [
      {
        mode: Mode.Pictures,
        modeTitleKey: "timeline.modes.pictures",
        component: TimelineGame,
        coverUrl: "/covers/timeline.webp",
        roundsComponent: TimelineRounds,
        roundsLayout: "fullscreen",
      },
      {
        mode: Mode.Persons,
        modeTitleKey: "timeline.modes.persons",
        component: TimelineGame,
        coverUrl: "/covers/timeline-persons.webp",
        roundsComponent: TimelineRounds,
        roundsLayout: "fullscreen",
      },
    ],
  },
  {
    gameType: GameType.Trivium,
    gameTitleKey: "trivium.title",
    modes: [
      {
        // "fullscreen" family - TriviumRounds owns its own stepper state, same shape as
        // Geoguessr/Dateguessr/Who'sThatPerson's rounds review.
        mode: Mode.Birthday,
        modeTitleKey: "trivium.modes.birthday",
        component: TriviumGame,
        coverUrl: "/covers/trivium-birthday.webp",
        roundsComponent: TriviumRounds,
        roundsLayout: "fullscreen",
      },
      {
        // Same components as Birthday - they read their mode from the URL and swap only which
        // question types the backend picks from (see TriviumGame's own useParams read).
        mode: Mode.Photos,
        modeTitleKey: "trivium.modes.photos",
        component: TriviumGame,
        coverUrl: "/covers/trivium-photos.webp",
        roundsComponent: TriviumRounds,
        roundsLayout: "fullscreen",
      },
      {
        // Same components again - questions about names and faces.
        mode: Mode.Persons,
        modeTitleKey: "trivium.modes.persons",
        component: TriviumGame,
        coverUrl: "/covers/trivium-persons.webp",
        roundsComponent: TriviumRounds,
        roundsLayout: "fullscreen",
      },
      {
        // Same components again - always shows an image (see TriviumGame's AssetPhoto branch).
        mode: Mode.Location,
        modeTitleKey: "trivium.modes.location",
        component: TriviumGame,
        coverUrl: "/covers/trivium-location.webp",
        roundsComponent: TriviumRounds,
        roundsLayout: "fullscreen",
      },
      {
        // Same components again - the union of every other mode's question kinds.
        mode: Mode.Mixed,
        modeTitleKey: "trivium.modes.mixed",
        component: TriviumGame,
        coverUrl: "/covers/trivium-mixed.webp",
        roundsComponent: TriviumRounds,
        roundsLayout: "fullscreen",
      },
    ],
  },
]

export function findCatalogMode(gameType: string, mode: string): CatalogMode | undefined {
  return findCatalogGame(gameType)?.modes.find((m) => m.mode === mode)
}

export function findCatalogGame(gameType: string): CatalogGame | undefined {
  return GAME_CATALOG.find((game) => game.gameType === gameType)
}

// The catalog entry for the /:gameType/:mode (or /daily/:gameType/:mode) route being rendered.
// Game screens read their titles/cover/rounds view from here instead of having them threaded down
// as props: this module only imports the game components lazily, so a game importing it back is
// no static cycle.
export function useCatalogEntry(): { game: CatalogGame; mode: CatalogMode } | undefined {
  const { gameType, mode } = useParams<{ gameType: string; mode: string }>()
  const game = gameType ? findCatalogGame(gameType) : undefined
  const catalogMode = game && mode ? game.modes.find((m) => m.mode === mode) : undefined
  return game && catalogMode ? { game, mode: catalogMode } : undefined
}
