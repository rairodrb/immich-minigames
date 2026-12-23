// The sequence a fresh round plays before the player can answer: reveal the question one word at
// a time (every word is always laid out in its final place, just invisible until its turn - see
// TriviumGame's render - so the text never shifts as it appears), hold it fully revealed for a
// beat, then slide the alternatives up from off-screen (and start the answer timer). Answering
// itself folds back onto useRoundGame's own `phase` ("guessing"/"submitting"/"revealed") - this
// only covers what happens before a guess is even possible, plus which option is pending.
export type RevealStage = "revealing" | "holding" | "alternatives"

export interface TriviumRevealState {
  stage: RevealStage
  revealedWordCount: number
  // Set once the question's hold has elapsed - the alternatives only actually slide up once this
  // AND every alternative's photo has loaded.
  holdElapsed: boolean
  // The moment (performance.now()) the alternatives became interactable - the zero point elapsed_ms
  // is measured from.
  alternativesShownAt: number | null
  // AssetPhoto reports its own load state through onReadyChange (it doesn't go through the
  // thumbnail queue). Reset with the rest on a new round, rather than waiting on AssetPhoto's own
  // src-changed effect to report "not ready" a render or two later.
  assetPhotoReady: boolean
  // Which alternative the player clicked, while the guess is in flight - TriviumOptionState has no
  // notion of "which one was picked", so this singles it out as "pending" instead of every option
  // looking unresponsive until the backend replies.
  pendingIndex: number | null
}

export type TriviumRevealAction =
  | { type: "newRound" }
  | { type: "wordRevealed" }
  | { type: "questionRevealed" }
  | { type: "holdElapsed" }
  | { type: "alternativesShown"; at: number }
  | { type: "assetReadyChanged"; ready: boolean }
  | { type: "picked"; index: number }

export const INITIAL_TRIVIUM_REVEAL: TriviumRevealState = {
  stage: "revealing",
  revealedWordCount: 0,
  holdElapsed: false,
  alternativesShownAt: null,
  assetPhotoReady: false,
  pendingIndex: null,
}

export function triviumRevealReducer(
  state: TriviumRevealState,
  action: TriviumRevealAction,
): TriviumRevealState {
  switch (action.type) {
    case "newRound":
      return INITIAL_TRIVIUM_REVEAL
    case "wordRevealed":
      return state.stage === "revealing"
        ? { ...state, revealedWordCount: state.revealedWordCount + 1 }
        : state
    case "questionRevealed":
      return state.stage === "revealing" ? { ...state, stage: "holding" } : state
    case "holdElapsed":
      return state.stage === "holding" ? { ...state, holdElapsed: true } : state
    case "alternativesShown":
      return state.stage === "holding" && state.holdElapsed
        ? { ...state, stage: "alternatives", alternativesShownAt: action.at }
        : state
    case "assetReadyChanged":
      return state.assetPhotoReady === action.ready
        ? state
        : { ...state, assetPhotoReady: action.ready }
    case "picked":
      return { ...state, pendingIndex: action.index }
  }
}
