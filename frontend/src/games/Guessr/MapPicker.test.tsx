// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { render } from "@testing-library/react"

import { MapPicker } from "./MapPicker"

// MapLibre needs WebGL. This stand-in keeps the one behavior under test: remove() already removes
// every control, and a control removed twice throws.
vi.mock("maplibre-gl", () => {
  class AttributionControl {
    map: object | undefined
    onRemove() {
      if (!this.map) throw new TypeError("control removed twice")
      this.map = undefined
    }
  }
  const toggle = { enable: () => {}, disable: () => {} }
  class MapLibreMap {
    dragPan = toggle
    scrollZoom = toggle
    touchZoomRotate = toggle
    doubleClickZoom = toggle
    controls: AttributionControl[] = []
    on() {}
    getLayer() {}
    getSource() {}
    addControl(control: AttributionControl) {
      control.map = this
      this.controls.push(control)
    }
    removeControl(control: AttributionControl) {
      this.controls = this.controls.filter((c) => c !== control)
      control.onRemove()
    }
    remove() {
      for (const control of this.controls) control.onRemove()
      this.controls = []
    }
  }
  return {
    AttributionControl,
    MapLibreMap,
    GeoJSONSource: class {},
    LngLatBounds: class {},
    Marker: class {},
  }
})
vi.mock("../../theme/useTheme", () => ({ useTheme: () => ({ resolved: "light" }) }))

describe("MapPicker", () => {
  it("unmounts cleanly while expanded, as it does when the last round's reveal ends", () => {
    const { unmount } = render(<MapPicker pin={null} onPinChange={() => {}} forceExpanded />)
    expect(unmount).not.toThrow()
  })

  it("still drops the attribution when it collapses", () => {
    const { rerender } = render(<MapPicker pin={null} onPinChange={() => {}} forceExpanded />)
    expect(() => rerender(<MapPicker pin={null} onPinChange={() => {}} />)).not.toThrow()
  })
})
