import { describe, expect, it } from "vitest"

import { loginRedirectTarget } from "./loginRedirect"

const from = (pathname: string, search = "", hash = "") => ({
  from: { pathname, search, hash, state: null, key: "k" },
})

describe("loginRedirectTarget", () => {
  it("goes to the main menu when nothing redirected here", () => {
    expect(loginRedirectTarget(null)).toBe("/")
    expect(loginRedirectTarget(undefined)).toBe("/")
    expect(loginRedirectTarget({})).toBe("/")
  })

  it("returns to the page that redirected here, query string and hash included", () => {
    expect(loginRedirectTarget(from("/timeline/classic", "?x=1", "#top"))).toBe(
      "/timeline/classic?x=1#top",
    )
  })

  it("never follows anything but an in-app path", () => {
    expect(loginRedirectTarget(from("//evil.example/path"))).toBe("/")
    expect(loginRedirectTarget(from("https://evil.example"))).toBe("/")
    expect(loginRedirectTarget({ from: { pathname: 42 } })).toBe("/")
  })

  it("does not send a fresh login straight back to the login page", () => {
    expect(loginRedirectTarget(from("/login"))).toBe("/")
  })
})
