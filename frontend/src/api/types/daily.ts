// Daily games, player-facing status. Mirrors backend/src/api/dto/daily.py (see
// services/games_service.py's GamesService.get_daily_status).

export type DailyModeStatusValue = "not_played" | "in_progress" | "finished"

export interface DailyModeStatusOut {
  game_type: string
  mode: string
  status: DailyModeStatusValue
  game_id: string | null
  score: number | null
}

export interface DailyStatusOut {
  // ISO datetimes (server time) - the countdown ticks off their offset rather than trusting the
  // client's own clock alone (see menu/DailyCountdown.tsx).
  resets_at: string
  server_now: string
  modes: DailyModeStatusOut[]
  // Client-only, not part of the backend's response: the local Date.now() at which this response
  // arrived (stamped by api/daily.ts's getDailyStatus). A cached status can be minutes old by the
  // time something reads it, so server_now alone would put the countdown that far behind - this
  // is what lets it subtract that age back out.
  received_at: number
}
