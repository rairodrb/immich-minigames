import { useQuery } from "@tanstack/react-query"

import { apiClient } from "./client"
import { queryKeys } from "./queryClient"
import type { ConfigOut } from "./types/config"

export async function getConfig(): Promise<ConfigOut> {
  const { data } = await apiClient.get<ConfigOut>("/config")
  return data
}

export type ImmichEntityKind = "asset" | "person" | "album"

const WEB_PATHS: Record<ImmichEntityKind, string> = {
  asset: "photos",
  person: "people",
  album: "albums",
}

// The mobile app's deep-link handler reads the intent from the URI's *host* and the id from a query
// param, so these aren't the web paths with a different scheme - "asset" and "album" are singular
// there, and only "people" happens to match.
const APP_HOSTS: Record<ImmichEntityKind, string> = {
  asset: "asset",
  person: "people",
  album: "album",
}

export interface ImmichLinks {
  /** Immich's web UI - desktop, or mobile without the app installed. */
  webUrl: (kind: ImmichEntityKind, id: string) => string
  /** `immich://` deep link into the mobile app, which opens whichever server that app is logged
   * into - so, unlike webUrl, it carries no base URL of its own. */
  appUrl: (kind: ImmichEntityKind, id: string) => string
}

function linksFromBaseUrl(baseUrl: string): ImmichLinks {
  return {
    webUrl: (kind, id) => `${baseUrl}/${WEB_PATHS[kind]}/${id}`,
    appUrl: (kind, id) => `immich://${APP_HOSTS[kind]}?id=${encodeURIComponent(id)}`,
  }
}

// Module-level so its identity is stable, which is what lets the query memoize the derived links
// instead of rebuilding them on every render.
function selectLinks(config: ConfigOut): ImmichLinks | null {
  return config.immich_external_url ? linksFromBaseUrl(config.immich_external_url) : null
}

// Whether the server can send notifications at all. True until it says otherwise, so what depends on
// it doesn't pop in on every load of an installation that has them.
export function usePushConfigured(): boolean {
  const { data } = useQuery({
    queryKey: queryKeys.config,
    queryFn: getConfig,
    staleTime: Infinity,
  })
  return data === undefined || data.push_public_key !== null
}

// null both while loading, on failure and when Immich isn't configured - all mean "render nothing",
// which is exactly what ImmichLink.tsx does with this, so no caller needs its own conditional.
//
// Every ImmichLink on a page shares the one query, so mounting several at once (one per row of the
// Immichdle table) still fires a single /config request, and it's fetched once per tab session. A
// failure isn't remembered as "unconfigured": the next mount simply asks again.
export function useImmichLinks(): ImmichLinks | null {
  const { data } = useQuery({
    queryKey: queryKeys.config,
    queryFn: getConfig,
    staleTime: Infinity,
    select: selectLinks,
  })
  return data ?? null
}
