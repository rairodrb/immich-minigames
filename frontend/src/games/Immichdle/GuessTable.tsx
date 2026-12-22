import { useTranslation } from "react-i18next"

import { EntryOptionsMenu } from "../shared/EntryOptionsMenu"
import { ImmichLink } from "../shared/ImmichLink"
import { ReportMenuItem } from "../shared/ReportMenuItem"
import { AnimatedGuessRow } from "./AnimatedGuessRow"
import { EntityCell } from "./EntityCell"
import { CLUE_CELL_WRAPPER_CLASS, CLUE_COL, PERSON_COL, ROW_MIN_H_CLASS } from "./guessTableColumns"
import type { GuessTableSpec } from "./guessTableSpecs"

const ACTIONS_COL = "w-10 flex-none md:w-12"

interface GuessTableProps<TRound extends { id: string }, TTarget> {
  spec: GuessTableSpec<TRound, TTarget>
  history: TRound[]
  // When present, draws the target's own row above the guesses and adds a "Ver en Immich" menu to
  // every row. Undefined during live play (the target is redacted until the game finishes), which
  // keeps the live table free of the actions column.
  target?: TTarget
  // The guess-reveal sequence - when this matches a row in `history`, that row renders as an
  // AnimatedGuessRow instead of the plain static row below. Undefined in the rounds-review table,
  // where a finished game has nothing left to animate.
  animatingRoundId?: string | null
  onRowAnimationDone?: () => void
}

// Every past guess as a table: the guessed person/album on the left (thumbnail over name), then one
// square tile per clue - column labels appear once, in the header row, rather than being repeated
// on every tile. `inline-flex flex-col` makes the table size to its own natural (widest-row) width
// rather than shrinking to the container, so the surrounding `overflow-x-auto` scrolls *inside*
// the table when it doesn't fit, instead of the whole page growing wider.
export function GuessTable<TRound extends { id: string }, TTarget>({
  spec,
  history,
  target,
  animatingRoundId,
  onRowAnimationDone,
}: GuessTableProps<TRound, TTarget>) {
  const { t } = useTranslation()

  if (history.length === 0 && !target) return null

  function actions(id: string) {
    return (
      <div className={`${ACTIONS_COL} flex items-center justify-center`}>
        <EntryOptionsMenu>
          <ImmichLink kind={spec.entityKind} id={id} />
          <ReportMenuItem kind={spec.entityKind} id={id} />
        </EntryOptionsMenu>
      </div>
    )
  }

  const targetEntity = target !== undefined ? spec.targetEntity(target) : null

  return (
    <div className="w-full overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
      <div className="inline-flex min-w-full flex-col">
        <div className="flex border-b border-line">
          <div className={PERSON_COL} />
          {spec.columns.map((column) => (
            <div
              key={column.key}
              className={`${CLUE_COL} flex items-center justify-center p-1 text-center text-[10px] font-bold tracking-wide text-muted uppercase md:p-2 md:text-xs`}
            >
              {t(column.labelKey)}
            </div>
          ))}
          {target !== undefined && <div className={ACTIONS_COL} />}
        </div>

        {target !== undefined && targetEntity && (
          <div className={`flex border-t border-line ${ROW_MIN_H_CLASS}`}>
            <div className={PERSON_COL}>
              <EntityCell src={spec.thumbnailUrl(targetEntity.id)} name={targetEntity.name} />
            </div>
            {spec.columns.map((column) => (
              <div key={column.key} className={CLUE_CELL_WRAPPER_CLASS}>
                {column.targetCell(target)}
              </div>
            ))}
            {actions(targetEntity.id)}
          </div>
        )}

        {history.map((round) => {
          if (round.id === animatingRoundId) {
            return (
              <AnimatedGuessRow
                key={round.id}
                spec={spec}
                round={round}
                onDone={() => onRowAnimationDone?.()}
              />
            )
          }
          const guess = spec.guessEntity(round)
          return (
            <div
              key={round.id}
              className={`flex border-t border-line first:border-t-0 ${ROW_MIN_H_CLASS}`}
            >
              <div className={PERSON_COL}>
                <EntityCell src={spec.thumbnailUrl(guess.id)} name={guess.name} />
              </div>
              {spec.columns.map((column) => (
                <div key={column.key} className={CLUE_CELL_WRAPPER_CLASS}>
                  {column.cell(round)}
                </div>
              ))}
              {target !== undefined && actions(guess.id)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
