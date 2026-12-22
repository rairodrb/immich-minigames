import { useTranslation } from "react-i18next"

import { personThumbnailUrl, searchPersons } from "../../api/games"
import type { EntitySearchInputProps } from "./EntitySearchInput"
import { EntitySearchInput } from "./EntitySearchInput"

type PersonSearchInputProps = Pick<
  EntitySearchInputProps<{ id: string; name: string }>,
  "excludeIds" | "onSelect" | "disabled" | "focusOnTypeAnywhere" | "pending"
>

// Search-as-you-type picker over named people - used both for guessing (Immichdle,
// WhosThatPerson) and for non-guess selection (the profile skin picker, the admin's per-user
// skin). See EntitySearchInput for the behavior.
export function PersonSearchInput(props: PersonSearchInputProps) {
  const { t } = useTranslation()
  return (
    <EntitySearchInput
      {...props}
      search={searchPersons}
      thumbnailUrl={personThumbnailUrl}
      placeholder={t("immichdle.searchPlaceholder")}
    />
  )
}
