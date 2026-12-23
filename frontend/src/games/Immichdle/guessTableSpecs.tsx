import type { ReactNode } from "react"

import { albumThumbnailUrl, personThumbnailUrl } from "../../api/games"
import type { AlbumdleRoundOut, ImmichdleRoundOut } from "../../api/types/immichdle"
import { AlbumDominantFaceCell } from "./AlbumDominantFaceCell"
import type { AlbumTargetSnapshot } from "./albumClueColors"
import { ALBUM_CLUE_COLUMNS } from "./albumGuessTableColumns"
import { AnimatedClueCell } from "./AnimatedClueCell"
import type { ClueResult, TargetSnapshot } from "./clueColors"
import { ClueCell } from "./ClueCell"
import { CLUE_COLUMNS, FADE_IN_ANIMATION_STYLE } from "./guessTableColumns"

// One column of GuessTable, rendered three ways: a static guess row, the target row (rounds
// review), and AnimatedGuessRow's reveal (`revealed` false = still a pending tile).
export interface GuessColumn<TRound, TTarget> {
  key: string
  labelKey: string
  cell: (round: TRound) => ReactNode
  targetCell: (target: TTarget) => ReactNode
  animatedCell: (round: TRound, revealed: boolean) => ReactNode
}

// Everything GuessTable/AnimatedGuessRow need to know about one Immichdle mode. Persondle and
// Albumdle are two modes of the same game, so they share one table and differ only here.
export interface GuessTableSpec<TRound, TTarget> {
  entityKind: "person" | "album"
  columns: readonly GuessColumn<TRound, TTarget>[]
  thumbnailUrl: (id: string) => string
  guessEntity: (round: TRound) => { id: string; name: string | null }
  targetEntity: (target: TTarget) => { id: string; name: string }
}

// A column whose tile is a plain ClueCell (every clue but Albumdle's dominant face).
function clueColumn<TRound, TTarget>(column: {
  key: string
  labelKey: string
  compute: (round: TRound) => ClueResult
  computeTarget: (target: TTarget) => ClueResult
}): GuessColumn<TRound, TTarget> {
  return {
    key: column.key,
    labelKey: column.labelKey,
    cell: (round) => <ClueCell clue={column.compute(round)} />,
    targetCell: (target) => <ClueCell clue={column.computeTarget(target)} />,
    animatedCell: (round, revealed) => (
      <AnimatedClueCell clue={column.compute(round)} revealed={revealed} />
    ),
  }
}

export const PERSONDLE_TABLE: GuessTableSpec<ImmichdleRoundOut, TargetSnapshot> = {
  entityKind: "person",
  columns: CLUE_COLUMNS.map((column) => clueColumn<ImmichdleRoundOut, TargetSnapshot>(column)),
  thumbnailUrl: personThumbnailUrl,
  guessEntity: (round) => ({ id: round.guess_person_id!, name: round.guess_person_name }),
  targetEntity: (target) => ({ id: target.personId, name: target.name }),
}

// Needs a face thumbnail, which doesn't fit ClueCell's generic centered-text tile.
const DOMINANT_FACE_COLUMN: GuessColumn<AlbumdleRoundOut, AlbumTargetSnapshot> = {
  key: "dominantFace",
  labelKey: "immichdle.album.clues.dominantFace",
  cell: (round) => (
    <AlbumDominantFaceCell
      personId={round.clues!.dominant_face_person_id}
      name={round.clues!.dominant_face_name}
      extraCount={round.clues!.dominant_face_extra_count}
      comparison={round.clues!.dominant_face_comparison}
    />
  ),
  targetCell: (target) => (
    <AlbumDominantFaceCell
      personId={target.dominantPersonId}
      name={target.dominantPersonName}
      extraCount={target.dominantExtraCount}
      comparison={target.dominantPersonId ? "match" : null}
    />
  ),
  animatedCell: (round, revealed) =>
    revealed ? (
      <div className="w-full" style={FADE_IN_ANIMATION_STYLE}>
        {DOMINANT_FACE_COLUMN.cell(round)}
      </div>
    ) : (
      <AlbumDominantFaceCell personId={null} name={null} extraCount={0} comparison={null} pending />
    ),
}

const albumClueColumns = ALBUM_CLUE_COLUMNS.map((column) =>
  clueColumn<AlbumdleRoundOut, AlbumTargetSnapshot>(column),
)

export const ALBUMDLE_TABLE: GuessTableSpec<AlbumdleRoundOut, AlbumTargetSnapshot> = {
  entityKind: "album",
  // Order fixed by design: first asset date, assets, dominant face, common names, similarity,
  // unique faces.
  columns: [...albumClueColumns.slice(0, 2), DOMINANT_FACE_COLUMN, ...albumClueColumns.slice(2)],
  thumbnailUrl: (id) => albumThumbnailUrl(id, "thumbnail"),
  guessEntity: (round) => ({ id: round.guess_album_id!, name: round.guess_album_name }),
  targetEntity: (target) => ({ id: target.albumId, name: target.name }),
}
