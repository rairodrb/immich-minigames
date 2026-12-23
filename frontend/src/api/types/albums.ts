// Reusable across features (not just Albumdle's guess input) - mirrors backend/src/api/dto/
// albums.py - see backend/src/api/media_api.py's /albums/search.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type AlbumSearchResultOut = Schemas["AlbumSearchResultOut"]

export type AlbumSearchOut = Schemas["AlbumSearchOut"]
