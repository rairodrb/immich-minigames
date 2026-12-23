// Mirrors backend/src/api/dto/common.py - DTOs and glue shared across every game. Everything that
// doesn't spread across every game/mode lives in a sibling module instead (persons.ts, records.ts,
// leaderboard.ts, daily.ts, admin.ts, config.ts, plus one module per game - see api/types/*.ts).

import type { components, paths } from "./schema"

type Schemas = components["schemas"]

// Canonical game_type / mode identifiers, mirroring the keys of
// backend/src/games/registry.py's GAMES. Single source so the
// catalog, the game components and the discriminated-union tags below don't each hardcode the same
// strings.
export const GameType = {
  MoreOrLess: "more-or-less",
  Geoguessr: "geoguessr",
  Dateguessr: "dateguessr",
  Immichdle: "immichdle",
  WhosThatPerson: "whos-that-person",
  Timeline: "timeline",
  Trivium: "trivium",
} as const satisfies Record<string, RoundOut["game_type"]>
export type GameType = (typeof GameType)[keyof typeof GameType]

export const Mode = {
  PersonAssets: "personAssets",
  AlbumAssets: "albumAssets",
  PersonBirthDate: "personBirthDate",
  DistanceBetweenGuess: "distanceBetweenGuess",
  DaysToDate: "daysToDate",
  Person: "person",
  Album: "album",
  NamedFaces: "namedFaces",
  Arcade: "arcade",
  Birthday: "birthday",
  Photos: "photos",
  Location: "location",
  Mixed: "mixed",
} as const
export type Mode = (typeof Mode)[keyof typeof Mode]

export type CreateGameIn = Schemas["CreateGameIn"]

// Every game's round shape, discriminated by game_type (and mode, for Immichdle's two).
export type RoundOut = GameOut["rounds"][number]

// - reveal: Only ever populated once a finished Persondle/Albumdle game reveals its mystery target
//   - null for every other game/mode and for one of these two still in progress, where revealing it
//   would be a straight cheat.
// - config: Live, admin-configurable values this game's UI needs, keyed by name - each game reads
//   its own (Geoguessr/Dateguessr: total_rounds, WhosThatPerson: total_people + face_box_growth,
//   Trivium: answer_time_seconds + max_rounds) and falls back to its own default. Empty for most games.
// - daily_challenge_date: Set only for a daily-challenge game, null for every normal game. Lets the
//   frontend recognize a resumed/loaded game as a daily one after a page reload (see
//   games/shared/useRoundGame.ts).
export type GameOut = Schemas["GameOut"]

// Idle-screen "Continuar" lookup. A wrapper (not a bare nullable GameOut/404) so "no
// active game" - the expected result on every idle-screen visit - is never mistaken for an error.
export type CurrentGameOut = Schemas["CurrentGameOut"]

// The guess bodies share one endpoint (POST /games/{id}/rounds/{roundId}) - see playRound in
// api/games.ts. Which one is valid is fixed by the game's type/mode server-side, not restated here.
export type PlayRoundIn =
  paths["/api/v1/games/{game_id}/rounds/{round_id}"]["post"]["requestBody"]["content"]["application/json"]

// - correct: Binary-guess concept (MoreOrLess) - null for games with a continuous score
//   (Geoguessr).
// - answered_round: The just-answered round, with its answer now revealed.
// - reveal: Same as GameOut.reveal, set on the guess that finishes a Persondle/Albumdle game.
export type PlayRoundOut = Schemas["PlayRoundOut"]

// Profile "Ver juegos" modal - mirrors backend/src/api/dto/common.py's
// RecentGameOut/RecentGamesOut. Only ever finished or abandoned games (never a still-active one).
// - is_daily: Whether this was a daily-challenge game (see menu/DailySection.tsx).
export type RecentGameOut = Schemas["RecentGameOut"]

export type RecentGamesOut = Schemas["RecentGamesOut"]
