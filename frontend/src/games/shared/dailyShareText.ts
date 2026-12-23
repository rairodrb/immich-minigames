import type { TFunction } from "i18next"

import { GameType, Mode } from "../../api/types/common"
import type { GameOut } from "../../api/types/common"
import type {
  DateguessrRoundOut,
  FullguessrRoundOut,
  GeoguessrRoundOut,
  GuessrRoundOut,
} from "../../api/types/guessr"
import type { ImmichdleRoundOut } from "../../api/types/immichdle"
import type { WhosThatPersonRoundOut } from "../../api/types/whosThatPerson"
import { fixedLengthResult } from "../Trivium/correctCount"
import { scoreLevel } from "./resultLevel"
import type { ResultLevel } from "./resultLevel"

const LEVEL_EMOJI: Record<ResultLevel, string> = { good: "🟩", mid: "🟨", bad: "🟥" }

// The header's day in the reader's locale, or nothing for a game with no challenge date (rather
// than inventing one).
function shareDate(t: TFunction, iso: string | null | undefined): string {
  return iso ? t("daily.share.date", { date: new Date(iso) }) : ""
}

function placeDetail(t: TFunction, round: GeoguessrRoundOut | FullguessrRoundOut): string {
  return round.distance_km == null
    ? t("daily.share.kmUnknown")
    : t("daily.share.km", { value: round.distance_km })
}

function dateDetail(t: TFunction, round: DateguessrRoundOut | FullguessrRoundOut): string {
  return t("daily.share.days", { count: round.days_off ?? "?" })
}

// How far off a round's guess was, in its own mode's terms.
function guessrDetail(t: TFunction, round: GuessrRoundOut): string {
  switch (round.mode) {
    case Mode.Geoguessr:
      return placeDetail(t, round)
    case Mode.Dateguessr:
      return dateDetail(t, round)
    case Mode.Fullguessr:
      return `${placeDetail(t, round)} · ${dateDetail(t, round)}`
  }
}

function guessrBody(t: TFunction, game: GameOut): string {
  const lines = (game.rounds as GuessrRoundOut[]).map((round) => {
    const delta = round.score_delta ?? 0
    return t("daily.share.roundLine", {
      color: LEVEL_EMOJI[scoreLevel(delta, game.config.max_score)],
      points: delta,
      detail: guessrDetail(t, round),
    })
  })
  return [...lines, t("daily.share.total", { score: game.score })].join("\n")
}

function whosThatPersonCorrectTotal(game: GameOut): { correct: number; total: number } {
  const rounds = game.rounds as WhosThatPersonRoundOut[]
  const correct = rounds.reduce(
    (sum, round) => sum + round.faces.filter((f) => f.correct === true).length,
    0,
  )
  const total =
    game.config.total_people ?? rounds.reduce((sum, round) => sum + round.faces.length, 0)
  return { correct, total }
}

function triviumHeadline(t: TFunction, game: GameOut): string {
  const fixed = fixedLengthResult(game)
  return fixed
    ? t("daily.share.triviumFixed", fixed)
    : t("daily.share.trivium", { count: game.rounds.length })
}

// The per-game emoji share summary, built client-side from an already-finished GameOut (score,
// each round's score_delta/distance/days-off) - no backend endpoint needed for this.
export function buildDailyShareBody(t: TFunction, game: GameOut): string {
  switch (game.type) {
    case GameType.MoreOrLess:
      return t("daily.share.moreOrLess", { score: game.score })

    case GameType.Guessr:
      return guessrBody(t, game)

    case GameType.Immichdle: {
      const rounds = game.rounds as ImmichdleRoundOut[]
      const won = rounds[rounds.length - 1]?.correct === true
      const line = won
        ? t("daily.share.immichdleWon", { attempts: rounds.length })
        : t("daily.share.immichdleLost")
      return `${line}\n${t("daily.share.total", { score: game.score })}`
    }

    case GameType.WhosThatPerson: {
      const { correct, total } = whosThatPersonCorrectTotal(game)
      return `${t("daily.share.whosThatPerson", { correct, total })}\n${t("daily.share.total", { score: game.score })}`
    }

    case GameType.Timeline:
      // Score IS the streak of correctly placed cards, same "score doubles as the headline count"
      // shape as MoreOrLess's own streak line above.
      return `${t("daily.share.timeline", { count: game.score })}\n${t("daily.share.total", { score: game.score })}`

    case GameType.Trivium:
      // Unlike Timeline's score-is-the-streak, Trivium's score is points (time-based, see
      // games/trivium/round.py's calculate_score), so the headline is triviumHeadline's
      // count, not the score itself - hence the separate total line, same shape as
      // Immichdle/WhosThatPerson.
      return `${triviumHeadline(t, game)}\n${t("daily.share.total", { score: game.score })}`

    default:
      return t("daily.share.total", { score: game.score })
  }
}

export function buildDailyShareMessage(
  t: TFunction,
  game: GameOut,
  gameTitle: string,
  modeTitle: string,
  link: string,
): string {
  const header = t("daily.share.header", {
    game: `${gameTitle} - ${modeTitle}`,
    date: shareDate(t, game.daily_challenge_date),
  })
  return `${header}\n${buildDailyShareBody(t, game)}\n${link}`
}

// The condensed "todos resumidos a una linea" variant - one line per mode instead of each mode's
// full round-by-round breakdown, used when every enabled daily mode has been played
// (menu/DailySection.tsx's header share button).
export function buildDailyShareOneLiner(t: TFunction, game: GameOut): string {
  switch (game.type) {
    case GameType.MoreOrLess:
      return t("daily.share.moreOrLess", { score: game.score })

    case GameType.Guessr: {
      const rounds = game.rounds as GuessrRoundOut[]
      const squares = rounds
        .map((round) => LEVEL_EMOJI[scoreLevel(round.score_delta ?? 0, game.config.max_score)])
        .join("")
      return `${squares} ${game.score}pts`
    }

    case GameType.Immichdle: {
      const rounds = game.rounds as ImmichdleRoundOut[]
      const won = rounds[rounds.length - 1]?.correct === true
      return won
        ? t("daily.share.immichdleWon", { attempts: rounds.length })
        : t("daily.share.immichdleLost")
    }

    case GameType.WhosThatPerson: {
      const { correct, total } = whosThatPersonCorrectTotal(game)
      return t("daily.share.whosThatPerson", { correct, total })
    }

    case GameType.Timeline:
      // One-liner: just the first line - the score is already in it.
      return t("daily.share.timeline", { count: game.score })

    case GameType.Trivium:
      return triviumHeadline(t, game)

    default:
      return `${game.score}pts`
  }
}

export function buildDailyShareAllMessage(
  t: TFunction,
  entries: { gameTitle: string; modeTitle: string; game: GameOut }[],
  link: string,
): string {
  const header = t("daily.share.allHeader", {
    date: shareDate(t, entries[0]?.game.daily_challenge_date),
  })
  const lines = entries.map(
    ({ gameTitle, modeTitle, game }) =>
      `${gameTitle} - ${modeTitle}: ${buildDailyShareOneLiner(t, game)}`,
  )
  return [header, ...lines, link].join("\n")
}
