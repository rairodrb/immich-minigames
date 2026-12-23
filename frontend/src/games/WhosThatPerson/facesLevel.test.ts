import { expect, it } from "vitest"

import { facesLevel } from "./facesLevel"

it("is good only when every face is right, bad only when none is", () => {
  expect(facesLevel(3, 3)).toBe("good")
  expect(facesLevel(1, 3)).toBe("mid")
  expect(facesLevel(0, 3)).toBe("bad")
  expect(facesLevel(1, 1)).toBe("good")
})
