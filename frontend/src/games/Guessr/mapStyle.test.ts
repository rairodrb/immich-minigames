import { describe, expect, it } from "vitest"

import { buildGeoguessrMapStyle } from "./mapStyle"

describe("buildGeoguessrMapStyle", () => {
  it("filters every place label layer, so no layer draws another level's places", () => {
    const placeLayers = buildGeoguessrMapStyle("light").layers.filter(
      (layer) => "source-layer" in layer && layer["source-layer"] === "place",
    )
    expect(placeLayers.length).toBeGreaterThan(0)
    for (const layer of placeLayers) {
      expect(layer, layer.id).toHaveProperty("filter")
    }
  })
})
