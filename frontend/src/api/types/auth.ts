// Mirrors backend/src/api/dto/auth.py - own accounts, unrelated to Immich's own users.

import type { components } from "./schema"

type Schemas = components["schemas"]

// - skin_person_id: Cosmetic avatar - an Immich Person id, or null if none picked yet. Shown in the
//   header's user circle (see menu/UserMenu.tsx) via personThumbnailUrl.
// - is_admin: Promoted server-side via ADMIN_EMAIL, never set from the frontend. Gates the admin
//   panel link (menu/UserMenu.tsx) and the /admin routes (admin/AdminLayout.tsx).
export type User = Schemas["UserOut"]

// - invite_code: Required except for the very first account (see backend/src/services/
//   auth_service.py's _authorize_registration bootstrap check).
export type RegisterIn = Schemas["RegisterIn"]

export type LoginIn = Schemas["LoginIn"]

// PATCH semantics - omit a field (or send undefined) to leave it unchanged, mirrors
// backend/src/api/dto/auth.py's UpdateProfileIn.
export type UpdateProfileIn = Schemas["UpdateProfileIn"]

// Mirrors backend/src/api/dto/auth.py's ChangePasswordIn.
export type ChangePasswordIn = Schemas["ChangePasswordIn"]

// Mirrors backend/src/api/dto/auth.py's ResetPasswordIn.
export type ResetPasswordIn = Schemas["ResetPasswordIn"]
