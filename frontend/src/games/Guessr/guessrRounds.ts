import type { TFunction } from "i18next"

import { GameType, Mode } from "../../api/types/common"
import type { RoundOut } from "../../api/types/common"
import type {
  DateguessrRoundOut,
  FullguessrRoundOut,
  GeoguessrRoundOut,
} from "../../api/types/guessr"

// What each mode's game screen and rounds review both need to know about its rounds.

type LatLng = { lat: number; lng: number }

export function isGeoguessrRound(round: RoundOut): round is GeoguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Geoguessr
}

export function isDateguessrRound(round: RoundOut): round is DateguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Dateguessr
}

export function isFullguessrRound(round: RoundOut): round is FullguessrRoundOut {
  return round.game_type === GameType.Guessr && round.mode === Mode.Fullguessr
}

function toLatLng(lat: number | null, lng: number | null): LatLng | null {
  return lat !== null && lng !== null ? { lat, lng } : null
}

export function guessPin(round: GeoguessrRoundOut | FullguessrRoundOut): LatLng | null {
  return toLatLng(round.guess_latitude, round.guess_longitude)
}

export function actualPin(round: GeoguessrRoundOut | FullguessrRoundOut): LatLng | null {
  return toLatLng(round.actual_latitude, round.actual_longitude)
}

// How far off an answered round's guess was, for the result card.
export function placeResult(t: TFunction, round: GeoguessrRoundOut | FullguessrRoundOut): string {
  return t("geoguessr.result.distance", { distance: round.distance_km ?? 0 })
}

export function dateResult(t: TFunction, round: DateguessrRoundOut | FullguessrRoundOut): string {
  return t("dateguessr.result.daysOff", { count: round.days_off ?? 0 })
}

export function placeAndDateResult(t: TFunction, round: FullguessrRoundOut): string {
  return `${placeResult(t, round)} · ${dateResult(t, round)}`
}
