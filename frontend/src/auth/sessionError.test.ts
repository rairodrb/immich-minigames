import { AxiosError, AxiosHeaders } from "axios"
import { describe, expect, it } from "vitest"

import { isNoSessionError } from "./sessionError"

function httpError(status: number): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError("failed", "ERR_BAD_RESPONSE", config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: {},
  })
}

describe("isNoSessionError", () => {
  it("treats a 401 as nobody being logged in", () => {
    expect(isNoSessionError(httpError(401))).toBe(true)
  })

  it("treats any other client error as an answer from the server too", () => {
    expect(isNoSessionError(httpError(403))).toBe(true)
  })

  it("does not read a server error as a lost session", () => {
    expect(isNoSessionError(httpError(500))).toBe(false)
    expect(isNoSessionError(httpError(502))).toBe(false)
  })

  it("does not read a request that got no answer as a lost session", () => {
    expect(isNoSessionError(new AxiosError("Network Error", "ERR_NETWORK"))).toBe(false)
    expect(isNoSessionError(new Error("offline"))).toBe(false)
  })
})
