// Reusable across features (not just Immichdle's guess input) - mirrors backend/src/api/dto/
// persons.py - see backend/src/api/media_api.py's /persons/search.

import type { components } from "./schema"

type Schemas = components["schemas"]

export type PersonSearchResultOut = Schemas["PersonSearchResultOut"]

export type PersonSearchOut = Schemas["PersonSearchOut"]
