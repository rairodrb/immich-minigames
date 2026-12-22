import { useTranslation } from "react-i18next"

import { albumThumbnailUrl, searchAlbums } from "../../api/games"
import type { EntitySearchInputProps } from "../shared/EntitySearchInput"
import { EntitySearchInput } from "../shared/EntitySearchInput"

type AlbumSearchInputProps = Pick<
  EntitySearchInputProps<{ id: string; name: string }>,
  "excludeIds" | "onSelect" | "disabled" | "focusOnTypeAnywhere" | "pending"
>

function albumThumbnail(albumId: string): string {
  return albumThumbnailUrl(albumId, "thumbnail")
}

// Albumdle's guess bar - search-as-you-type over albums. See EntitySearchInput for the behavior.
export function AlbumSearchInput(props: AlbumSearchInputProps) {
  const { t } = useTranslation()
  return (
    <EntitySearchInput
      {...props}
      search={searchAlbums}
      thumbnailUrl={albumThumbnail}
      placeholder={t("immichdle.album.searchPlaceholder")}
    />
  )
}
