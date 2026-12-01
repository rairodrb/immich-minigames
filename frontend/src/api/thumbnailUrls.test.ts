import { describe, expect, it } from "vitest"

import { albumThumbnailUrl, assetThumbnailUrl } from "./games"

describe("thumbnail URLs", () => {
  it("leaves the default preview size out of the URL, so already-cached URLs keep matching", () => {
    expect(assetThumbnailUrl("a1")).toBe("/api/v1/assets/a1/thumbnail")
    expect(albumThumbnailUrl("b1", "preview")).toBe("/api/v1/albums/b1/thumbnail")
  })

  it("asks for the small derivative explicitly", () => {
    expect(assetThumbnailUrl("a1", "thumbnail")).toBe("/api/v1/assets/a1/thumbnail?size=thumbnail")
    expect(albumThumbnailUrl("b1", "thumbnail")).toBe("/api/v1/albums/b1/thumbnail?size=thumbnail")
  })
})
