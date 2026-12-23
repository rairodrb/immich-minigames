import {
  assetCountClue,
  assetCountTargetClue,
  commonNamesClue,
  commonNamesTargetClue,
  firstAssetDateClue,
  firstAssetDateTargetClue,
  similarityClue,
  similarityTargetClue,
  uniqueFaceCountClue,
  uniqueFaceCountTargetClue,
} from "./albumClueColors"

// The 5 clues that render through the shared ClueCell (mirrors guessTableColumns.ts's
// CLUE_COLUMNS) - the 6th, dominant face, isn't here since it renders through
// AlbumDominantFaceCell instead; guessTableSpecs.tsx's ALBUMDLE_TABLE slots it in after the first
// two.
export const ALBUM_CLUE_COLUMNS = [
  {
    key: "firstAssetDate",
    labelKey: "immichdle.album.clues.firstAssetDate",
    compute: firstAssetDateClue,
    computeTarget: firstAssetDateTargetClue,
  },
  {
    key: "assetCount",
    labelKey: "immichdle.album.clues.assetCount",
    compute: assetCountClue,
    computeTarget: assetCountTargetClue,
  },
  {
    key: "commonNames",
    labelKey: "immichdle.album.clues.commonNames",
    compute: commonNamesClue,
    computeTarget: commonNamesTargetClue,
  },
  {
    key: "similarity",
    labelKey: "immichdle.album.clues.similarity",
    compute: similarityClue,
    computeTarget: similarityTargetClue,
  },
  {
    key: "uniqueFaceCount",
    labelKey: "immichdle.album.clues.uniqueFaceCount",
    compute: uniqueFaceCountClue,
    computeTarget: uniqueFaceCountTargetClue,
  },
] as const
