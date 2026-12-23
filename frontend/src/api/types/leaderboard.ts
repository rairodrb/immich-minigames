// Leaderboards (requires login, unlike the personal records in records.ts) -
// mirrors backend/src/api/dto/leaderboard.py.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type LeaderboardWindow = LeaderboardOut["window"]

export type LeaderboardEntryOut = Schemas["LeaderboardEntryOut"]

export type LeaderboardOut = Schemas["LeaderboardOut"]

// Same entry shape as the normal LeaderboardOut plus a streak, scoped to one specific day's
// challenge instead of a rolling window. The streak is null on any date other than today - the
// backend only computes it for the current day, since that's the only one showing the badge.
// - game_id: That account's game, to see how they played it - null until this account has finished
//   the same daily.
export type DailyLeaderboardEntryOut = Schemas["DailyLeaderboardEntryOut"]

// - today: The server's current day (YYYY-MM-DD) whatever `date` was asked for - the browser's own
//   date can be a different day than the server's daily reset when the two sit in different zones.
// - answer: The day's mystery person/album (Immichdle's modes only) - null while it would spoil it
//   for this account.
export type DailyLeaderboardOut = Schemas["DailyLeaderboardOut"]

export type DailyAnswerOut = Schemas["DailyAnswerOut"]
