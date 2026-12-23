import { AxiosError, AxiosHeaders } from "axios"
import type { AxiosResponse } from "axios"
import i18n from "i18next"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { apiErrorMessage, apiErrorStatus, failureKind } from "./errors"

// A bare i18next instance with just the keys under test, standing in for the app's real setup
// (i18n/index.ts), which also reads localStorage and lazy-loads every bundle.
beforeAll(async () => {
  await i18n.init({
    lng: "es",
    resources: {
      es: {
        translation: {
          apiErrors: {
            email_taken: "Ese correo ya está registrado.",
            rate_limited: "Demasiados intentos.",
          },
        },
      },
    },
  })
})

// The one place in the suite where axios itself is exercised rather than mocked - these two
// helpers exist precisely to recognize an AxiosError, so a hand-rolled fake would test nothing.
function axiosErrorWith(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  const response = {
    status,
    statusText: "",
    data,
    headers: {},
    config,
  } as AxiosResponse
  return new AxiosError("request failed", "ERR_BAD_REQUEST", config, {}, response)
}

// A request that never got a response at all (DNS failure, offline, CORS) - no `response` field.
function networkError(): AxiosError {
  return new AxiosError(
    "Network Error",
    AxiosError.ERR_NETWORK,
    { headers: new AxiosHeaders() },
    {},
  )
}

describe("apiErrorMessage", () => {
  it("translates the backend's error code into the UI language", () => {
    const err = axiosErrorWith(409, {
      detail: "email a@b.c is already registered",
      code: "email_taken",
    })
    expect(apiErrorMessage(err)).toBe("Ese correo ya está registrado.")
  })

  it("falls back to detail for a code it has no translation for", () => {
    const err = axiosErrorWith(400, { detail: "something new went wrong", code: "brand_new_code" })
    expect(apiErrorMessage(err)).toBe("something new went wrong")
  })

  it("treats a 429 without a code as rate limited", () => {
    // The per-email login limit is a plain HTTPException, so it carries no code of its own.
    const err = axiosErrorWith(429, { detail: "too many login attempts for this email" })
    expect(apiErrorMessage(err)).toBe("Demasiados intentos.")
  })

  it("surfaces the backend's own detail string when there is no code", () => {
    expect(apiErrorMessage(axiosErrorWith(409, { detail: "email already registered" }))).toBe(
      "email already registered",
    )
  })

  it("ignores a non-string detail, such as FastAPI's validation error list", () => {
    const validationDetail = [{ loc: ["body", "email"], msg: "field required", type: "missing" }]
    expect(apiErrorMessage(axiosErrorWith(422, { detail: validationDetail }))).toBeUndefined()
  })

  it("returns undefined when the response body has no detail", () => {
    expect(apiErrorMessage(axiosErrorWith(500, {}))).toBeUndefined()
    expect(apiErrorMessage(axiosErrorWith(500, null))).toBeUndefined()
  })

  it("returns undefined for a network error with no response", () => {
    expect(apiErrorMessage(networkError())).toBeUndefined()
  })

  it("returns undefined for things that are not axios errors", () => {
    expect(apiErrorMessage(new Error("boom"))).toBeUndefined()
    expect(apiErrorMessage(null)).toBeUndefined()
    expect(apiErrorMessage(undefined)).toBeUndefined()
    expect(apiErrorMessage("just a string")).toBeUndefined()
    expect(apiErrorMessage({ detail: "looks like one but isn't" })).toBeUndefined()
  })
})

describe("apiErrorStatus", () => {
  it("returns the HTTP status of a failed response", () => {
    // The branch the daily flow depends on: 409 "already played today" is a state, not an error.
    expect(apiErrorStatus(axiosErrorWith(409, {}))).toBe(409)
    expect(apiErrorStatus(axiosErrorWith(401, {}))).toBe(401)
  })

  it("returns undefined for a network error that never got a response", () => {
    expect(apiErrorStatus(networkError())).toBeUndefined()
  })

  it("returns undefined for things that are not axios errors", () => {
    expect(apiErrorStatus(new Error("boom"))).toBeUndefined()
    expect(apiErrorStatus(null)).toBeUndefined()
  })
})

describe("failureKind", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("says offline whenever the device reports no connection, whatever the error", () => {
    vi.stubGlobal("navigator", { onLine: false })
    expect(failureKind(axiosErrorWith(500, {}))).toBe("offline")
  })

  it("tells an unreachable server, a rate limit and a server error apart", () => {
    vi.stubGlobal("navigator", { onLine: true })
    const noResponse = new AxiosError("Network Error", "ERR_NETWORK")
    expect(failureKind(noResponse)).toBe("unreachable")
    expect(failureKind(axiosErrorWith(429, {}))).toBe("rate_limited")
    expect(failureKind(axiosErrorWith(500, {}))).toBe("server")
    expect(failureKind(new Error("boom"))).toBe("server")
  })
})
