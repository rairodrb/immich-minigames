import { useCountUp } from "../shared/useCountUp"
import type { ClueResult } from "./clueColors"
import { ClueCell } from "./ClueCell"
import { FADE_IN_ANIMATION_STYLE } from "./guessTableColumns"

const COUNT_UP_DURATION_MS = 420

// One clue tile within AnimatedGuessRow's sequence - a plain pending square (ClueCell's own
// `pending` state) until its turn, then fades in at its final color/value. Its own component, not
// inlined in a .map(), because the count-up needs a hook call and hooks can't live inside a
// callback.
export function AnimatedClueCell({ clue, revealed }: { clue: ClueResult; revealed: boolean }) {
  const isNumeric = clue.kind === "count" || clue.kind === "percent"
  const numericTarget = isNumeric && typeof clue.value === "number" ? clue.value : null
  // Only starts counting once `revealed` flips true - held at 0/not-done before that, same "target
  // null means hold" contract MoreOrLessGame already relies on.
  const { value: countValue } = useCountUp(revealed ? numericTarget : null, COUNT_UP_DURATION_MS)

  if (!revealed) return <ClueCell clue={clue} pending />

  // For kind: "date"/"text" numericTarget is null, so this is just `clue` unchanged - the count-up
  // only ever touches the columns where "the number writes in" actually makes sense.
  const displayClue: ClueResult = numericTarget !== null ? { ...clue, value: countValue } : clue
  return (
    // w-full: CLUE_CELL_WRAPPER_CLASS is a flex container (to center the pending tile within
    // ROW_MIN_H_CLASS's extra height), so this wrapper - a flex item - shrink-wraps to its content
    // by default instead of spanning the column's full width, and ClueCell's own
    // `aspect-square w-full` would collapse to the number's own tiny content size.
    <div className="w-full" style={FADE_IN_ANIMATION_STYLE}>
      <ClueCell clue={displayClue} />
    </div>
  )
}
