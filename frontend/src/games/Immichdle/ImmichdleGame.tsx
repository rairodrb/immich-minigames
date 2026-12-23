import type { ComponentType } from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"

import { playRound } from "../../api/games"
import { GameType, Mode } from "../../api/types/common"
import type { GameOut, PlayRoundIn, RoundOut } from "../../api/types/common"
import type {
  AlbumdleRevealOut,
  AlbumdleRoundOut,
  ImmichdleRoundOut,
  PersondleRevealOut,
} from "../../api/types/immichdle"
import type { GameComponentProps } from "../catalog"
import { SessionScreens } from "../shared/GameScreens"
import { GuardedBackButton } from "../shared/GuardedBackButton"
import { PersonAvatar } from "../shared/PersonAvatar"
import { PersonSearchInput } from "../shared/PersonSearchInput"
import { ScoreBadge } from "../shared/ScoreBadge"
import { useGameSession } from "../shared/useGameSession"
import type { AlbumTargetSnapshot } from "./albumClueColors"
import { AlbumSearchInput } from "./AlbumSearchInput"
import type { TargetSnapshot } from "./clueColors"
import { GuessTable } from "./GuessTable"
import type { GuessTableSpec } from "./guessTableSpecs"
import { ALBUMDLE_TABLE, PERSONDLE_TABLE } from "./guessTableSpecs"

const GAME_TYPE = GameType.Immichdle

interface SearchInputProps {
  excludeIds: Set<string>
  onSelect: (id: string) => void
  disabled: boolean
  pending?: boolean
  focusOnTypeAnywhere?: boolean
}

// What differs between Immichdle's two modes - Persondle guesses a person, Albumdle an album; the
// loop itself (search, guess, animated clue row, won/lost) is the same game.
interface ModeConfig<TRound extends ImmichdleRoundOut | AlbumdleRoundOut, TTarget> {
  mode: string
  // A mismatched game_type/mode means the backend returned something unexpected - the error
  // screen (via useGameSession's applyGame contract), not a thrown exception. The `mode` check
  // (not just game_type) is required because both modes share the same game_type with
  // differently-shaped rounds.
  isRound: (round: RoundOut) => round is TRound
  // GameOut.reveal is a plain union (the two modes share no discriminator field, unlike RoundOut's
  // game_type/mode) - narrowed structurally on a field only this mode's shape has.
  revealTarget: (reveal: GameOut["reveal"]) => { id: string; name: string } | null
  guessBody: (id: string) => PlayRoundIn
  table: GuessTableSpec<TRound, TTarget>
  SearchInput: ComponentType<SearchInputProps>
  descriptionKey: string
}

function isPersondleReveal(reveal: GameOut["reveal"]): reveal is PersondleRevealOut {
  return reveal != null && "person_id" in reveal
}

function isAlbumdleReveal(reveal: GameOut["reveal"]): reveal is AlbumdleRevealOut {
  return reveal != null && "album_id" in reveal
}

const PERSONDLE: ModeConfig<ImmichdleRoundOut, TargetSnapshot> = {
  mode: Mode.Person,
  isRound: (round): round is ImmichdleRoundOut =>
    round.game_type === GameType.Immichdle && round.mode === Mode.Person,
  revealTarget: (reveal) =>
    isPersondleReveal(reveal) ? { id: reveal.person_id, name: reveal.person_name } : null,
  guessBody: (id) => ({ person_id: id }),
  table: PERSONDLE_TABLE,
  SearchInput: PersonSearchInput,
  descriptionKey: "immichdle.start.description",
}

const ALBUMDLE: ModeConfig<AlbumdleRoundOut, AlbumTargetSnapshot> = {
  mode: Mode.Album,
  isRound: (round): round is AlbumdleRoundOut =>
    round.game_type === GameType.Immichdle && round.mode === Mode.Album,
  revealTarget: (reveal) =>
    isAlbumdleReveal(reveal) ? { id: reveal.album_id, name: reveal.album_name } : null,
  guessBody: (id) => ({ album_id: id }),
  table: ALBUMDLE_TABLE,
  SearchInput: AlbumSearchInput,
  descriptionKey: "immichdle.album.start.description",
}

interface GameState {
  id: string
  score: number
  finished: boolean
  won: boolean
  target: { id: string; name: string } | null
}

// Both Immichdle modes render through here; the route's mode picks the config. Mounted with a key
// per mode (GameRoute/DailyGameRoute), so switching modes never carries state across.
export function ImmichdleGame({ daily = false }: GameComponentProps) {
  const { mode } = useParams<{ mode: string }>()
  return mode === Mode.Album ? (
    <ImmichdleModeGame config={ALBUMDLE} daily={daily} />
  ) : (
    <ImmichdleModeGame config={PERSONDLE} daily={daily} />
  )
}

function ImmichdleModeGame<TRound extends ImmichdleRoundOut | AlbumdleRoundOut, TTarget>({
  config,
  daily,
}: {
  config: ModeConfig<TRound, TTarget>
  daily: boolean
}) {
  const { t } = useTranslation()
  const { isRound, revealTarget, table, SearchInput } = config

  const [game, setGame] = useState<GameState | null>(null)
  const [pendingRoundId, setPendingRoundId] = useState<string | null>(null)
  const [history, setHistory] = useState<TRound[]>([])
  // The guess-reveal sequence. `animatingRoundId` is the row GuessTable/AnimatedGuessRow is
  // currently running its own entrance/reveal timers for; the effect below only advances past it
  // once that row reports done.
  const [animatingRoundId, setAnimatingRoundId] = useState<string | null>(null)
  const [rowAnimationDone, setRowAnimationDone] = useState(false)
  // Stable reference across renders that don't change history - the search input's debounced
  // search effect depends on excludeIds by reference.
  const guessedIds = useMemo(
    () => new Set(history.map((r) => table.guessEntity(r).id)),
    [history, table],
  )

  // One in-flight ref for guesses - start/resume have their own inside useGameSession.
  const guessInFlightRef = useRef(false)

  // Shared by startGame (fresh GameOut, a single pending round) and resumeGame (an existing one,
  // any number of already-answered rounds plus one pending) - `g.rounds.slice(0, -1)` is the
  // answered history either way (empty for a fresh game), so both share this.
  function applyGame(g: GameOut): boolean {
    const answered = g.rounds.slice(0, -1)
    if (!answered.every(isRound)) return false
    const pending = g.rounds.at(-1)
    if (!pending || !isRound(pending)) return false
    setGame({ id: g.id, score: g.score, finished: false, won: false, target: null })
    setPendingRoundId(pending.id)
    setHistory([...answered].reverse())
    setAnimatingRoundId(null)
    setRowAnimationDone(false)
    return true
  }

  function hydrateFinishedDaily(g: GameOut): boolean {
    const lastRound = g.rounds.at(-1)
    if (!lastRound || !isRound(lastRound)) return false
    setGame({
      id: g.id,
      score: g.score,
      finished: true,
      won: lastRound.correct === true,
      target: revealTarget(g.reveal),
    })
    return true
  }

  const {
    screen,
    setScreen,
    busy,
    setBusy,
    hasCurrentGame,
    startGame,
    resumeGame,
    backToIdle,
    newRecord,
    failure,
    markDailyFinished,
    markRecordBeaten,
    fail,
    isCurrent,
    guarded,
  } = useGameSession({
    gameType: GAME_TYPE,
    mode: config.mode,
    daily,
    applyGame,
    hydrateFinishedDaily,
  })

  async function handleGuess(id: string) {
    if (!game || !pendingRoundId) return
    await guarded(guessInFlightRef, async (token) => {
      setBusy(true)
      try {
        const result = await playRound(game.id, pendingRoundId, config.guessBody(id))
        if (!isCurrent(token)) return
        const answeredRound = result.answered_round
        if (!isRound(answeredRound) || (result.next_round && !isRound(result.next_round))) {
          setScreen("error")
          return
        }

        setHistory((h) => [answeredRound, ...h])
        // Only set on the guess that finished the game - nothing to reveal before that.
        const target = revealTarget(result.reveal)
        setGame((g) =>
          g
            ? {
                ...g,
                score: result.score,
                finished: result.finished,
                won: result.correct === true,
                ...(target && { target }),
              }
            : g,
        )
        setPendingRoundId(result.next_round ? result.next_round.id : null)
        if (result.finished) {
          markDailyFinished(game.id, result.score)
          markRecordBeaten(result.score)
        }

        // Kicks off the row's own entrance/reveal timers (AnimatedGuessRow, via GuessTable) - the
        // watcher effect below advances the screen once it reports done.
        setAnimatingRoundId(answeredRound.id)
        setRowAnimationDone(false)
      } catch (err) {
        if (isCurrent(token)) fail(err)
      } finally {
        if (isCurrent(token)) setBusy(false)
      }
    })
  }

  // Advances past the guess-reveal sequence once the row's own animation is done - the target, when
  // this guess finished the game, already came with the guess's own response.
  useEffect(() => {
    if (!animatingRoundId || !rowAnimationDone) return
    setAnimatingRoundId(null)
    if (game?.finished) setScreen("finished")
  }, [animatingRoundId, rowAnimationDone, game?.finished, setScreen])

  if (screen !== "playing" || (daily && hasCurrentGame === null)) {
    return (
      <SessionScreens
        session={{
          screen,
          busy,
          hasCurrentGame,
          startGame,
          resumeGame,
          backToIdle,
          newRecord,
          failure,
        }}
        daily={daily}
        description={t(config.descriptionKey)}
        score={game?.score ?? 0}
        gameId={game?.id}
        finishedTitle={
          game ? t(game.won ? "immichdle.finished.won" : "immichdle.finished.lost") : undefined
        }
        finishedChildren={
          game?.target && (
            <div className="flex flex-col items-center gap-2">
              <PersonAvatar
                src={table.thumbnailUrl(game.target.id)}
                alt={game.target.name}
                size="lg"
              />
              <p className="text-xl font-bold text-primary">{game.target.name}</p>
            </div>
          )
        }
      />
    )
  }

  if (!game) return null

  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-app-bg px-[18px] py-[22px] md:px-10 md:py-7">
      <GuardedBackButton onExit={backToIdle} />
      <ScoreBadge label={t("common.score")} score={game.score} />

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center gap-4 pt-14 md:pt-16">
        {/* Search bar stays narrower/centered - the table below is free to be wider on desktop
            (up to the outer max-w-5xl), matching the rest of the app's cards rather than smashdle's
            own full-bleed layout. max-w-5xl (not -4xl) is deliberate: GuessTable's own natural
            desktop width (PERSON_COL + 6*CLUE_COL = 224+672 = 896px, plus its border) lands right at
            -4xl's 896px cap, so at -4xl it clips by a couple pixels and triggers an unnecessary
            horizontal scrollbar on desktop even though the table visually "fits". */}
        <div className="w-full md:max-w-md">
          <SearchInput
            excludeIds={guessedIds}
            onSelect={handleGuess}
            disabled={busy || !pendingRoundId || animatingRoundId !== null}
            pending={busy}
            focusOnTypeAnywhere
          />
        </div>

        <GuessTable
          spec={table}
          history={history}
          animatingRoundId={animatingRoundId}
          onRowAnimationDone={() => setRowAnimationDone(true)}
        />
      </div>
    </div>
  )
}
