// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { AssetCarousel } from "./AssetCarousel"

describe("AssetCarousel", () => {
  it("renders no arrows for a single asset", () => {
    render(<AssetCarousel assetIds={["a"]} alt="" index={0} onIndexChange={vi.fn()} />)
    expect(screen.queryByLabelText("common.nextPhoto")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("common.previousPhoto")).not.toBeInTheDocument()
  })

  it("clicking next reports index + 1, without touching its own state", () => {
    const onIndexChange = vi.fn()
    render(
      <AssetCarousel assetIds={["a", "b", "c"]} alt="" index={0} onIndexChange={onIndexChange} />,
    )

    fireEvent.click(screen.getByLabelText("common.nextPhoto"))

    expect(onIndexChange).toHaveBeenCalledWith(1)
  })

  it("clicking prev reports index - 1", () => {
    const onIndexChange = vi.fn()
    render(
      <AssetCarousel assetIds={["a", "b", "c"]} alt="" index={2} onIndexChange={onIndexChange} />,
    )

    fireEvent.click(screen.getByLabelText("common.previousPhoto"))

    expect(onIndexChange).toHaveBeenCalledWith(1)
  })

  it("prev is disabled at index 0, next is disabled at the last index", () => {
    const { rerender } = render(
      <AssetCarousel assetIds={["a", "b"]} alt="" index={0} onIndexChange={vi.fn()} />,
    )
    expect(screen.getByLabelText("common.previousPhoto")).toBeDisabled()
    expect(screen.getByLabelText("common.nextPhoto")).not.toBeDisabled()

    rerender(<AssetCarousel assetIds={["a", "b"]} alt="" index={1} onIndexChange={vi.fn()} />)
    expect(screen.getByLabelText("common.previousPhoto")).not.toBeDisabled()
    expect(screen.getByLabelText("common.nextPhoto")).toBeDisabled()
  })

  it("the next arrow is inert at the last index, never reporting past the bounds", () => {
    const onIndexChange = vi.fn()
    render(<AssetCarousel assetIds={["a", "b"]} alt="" index={1} onIndexChange={onIndexChange} />)

    fireEvent.click(screen.getByLabelText("common.nextPhoto"))

    expect(onIndexChange).not.toHaveBeenCalled()
  })

  it("re-rendering with a new index shows that photo, driven entirely by the prop", () => {
    const { rerender } = render(
      <AssetCarousel assetIds={["a", "b"]} alt="alt text" index={0} onIndexChange={vi.fn()} />,
    )
    expect(screen.getByAltText("alt text")).toHaveAttribute("src", expect.stringContaining("a"))

    rerender(
      <AssetCarousel assetIds={["a", "b"]} alt="alt text" index={1} onIndexChange={vi.fn()} />,
    )
    expect(screen.getByAltText("alt text")).toHaveAttribute("src", expect.stringContaining("b"))
  })

  describe("arrow keys", () => {
    function setup(index: number) {
      const onIndexChange = vi.fn()
      render(
        <AssetCarousel
          assetIds={["a", "b", "c"]}
          alt="photo"
          index={index}
          onIndexChange={onIndexChange}
        />,
      )
      return onIndexChange
    }

    it("move to the next and previous photo", () => {
      const onIndexChange = setup(1)
      fireEvent.keyDown(document.body, { key: "ArrowRight" })
      expect(onIndexChange).toHaveBeenLastCalledWith(2)
      fireEvent.keyDown(document.body, { key: "ArrowLeft" })
      expect(onIndexChange).toHaveBeenLastCalledWith(0)
    })

    it("stop at the last photo", () => {
      const onIndexChange = setup(2)
      fireEvent.keyDown(document.body, { key: "ArrowRight" })
      expect(onIndexChange).not.toHaveBeenCalled()
    })

    it("are left alone when another control used them or with a modifier", () => {
      const onIndexChange = setup(1)
      const ruler = document.createElement("div")
      ruler.addEventListener("keydown", (e) => e.preventDefault())
      document.body.append(ruler)
      fireEvent.keyDown(ruler, { key: "ArrowRight" })
      ruler.remove()
      fireEvent.keyDown(document.body, { key: "ArrowLeft", altKey: true })
      expect(onIndexChange).not.toHaveBeenCalled()
    })
  })

  describe("swipe", () => {
    function setup() {
      // jsdom has no pointer capture.
      Element.prototype.setPointerCapture = vi.fn()
      const onIndexChange = vi.fn()
      render(
        <AssetCarousel
          assetIds={["a", "b", "c"]}
          alt="photo"
          index={1}
          onIndexChange={onIndexChange}
        />,
      )
      return { onIndexChange, photo: screen.getByAltText("photo") }
    }

    function drag(el: Element, dx: number, dy = 0, end = fireEvent.pointerUp) {
      const to = { pointerId: 1, clientX: 200 + dx, clientY: 200 + dy }
      fireEvent.pointerDown(el, { pointerId: 1, clientX: 200, clientY: 200 })
      fireEvent.pointerMove(el, to)
      end(el, to)
    }

    it("left goes to the next photo, right to the previous one", () => {
      const { onIndexChange, photo } = setup()
      drag(photo, -100)
      expect(onIndexChange).toHaveBeenLastCalledWith(2)
      drag(photo, 100)
      expect(onIndexChange).toHaveBeenLastCalledWith(0)
    })

    it("ignores short, mostly vertical and cancelled drags", () => {
      const { onIndexChange, photo } = setup()
      drag(photo, -20)
      drag(photo, -80, 100)
      drag(photo, -100, 0, fireEvent.pointerCancel)
      expect(onIndexChange).not.toHaveBeenCalled()
    })

    it("pans instead of changing photo while zoomed in", () => {
      const { onIndexChange, photo } = setup()
      fireEvent.wheel(photo, { deltaY: -500 })
      drag(photo, -100)
      expect(onIndexChange).not.toHaveBeenCalled()
    })

    it("ignores the finger left over from a pinch", () => {
      const { onIndexChange, photo } = setup()
      fireEvent.pointerDown(photo, { pointerId: 1, clientX: 200, clientY: 200 })
      fireEvent.pointerDown(photo, { pointerId: 2, clientX: 300, clientY: 200 })
      fireEvent.pointerUp(photo, { pointerId: 2, clientX: 300, clientY: 200 })
      fireEvent.pointerMove(photo, { pointerId: 1, clientX: 50, clientY: 200 })
      fireEvent.pointerUp(photo, { pointerId: 1, clientX: 50, clientY: 200 })
      expect(onIndexChange).not.toHaveBeenCalled()
    })
  })
})
