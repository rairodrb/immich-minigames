// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { AuthField } from "./AuthField"

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }))

describe("AuthField", () => {
  it("lets a password be shown and hidden again", () => {
    render(<AuthField name="password" type="password" label="Password" />)
    const input = screen.getByLabelText("Password")
    expect(input).toHaveAttribute("type", "password")

    fireEvent.click(screen.getByRole("button", { name: "auth.fields.showPassword" }))
    expect(input).toHaveAttribute("type", "text")

    fireEvent.click(screen.getByRole("button", { name: "auth.fields.hidePassword" }))
    expect(input).toHaveAttribute("type", "password")
  })

  it("adds no toggle to a field that isn't a password", () => {
    render(<AuthField name="email" type="email" label="Email" />)
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email")
    expect(screen.queryByRole("button")).toBeNull()
  })
})
