import { describe, expect, it } from "vitest";
import { getAuthOptions } from "@/lib/auth-flow";

describe("Account entry actions", () => {
  it("opens account creation without requiring an email in the app", () => {
    expect(getAuthOptions("", "signup")).toEqual({
      callbackURL: "/", errorCallbackURL: "/auth", locale: "ar",
    });
  });
  it("opens recovery without requiring an email in the app", () => {
    expect(getAuthOptions("", "recovery")).toEqual({
      callbackURL: "/", errorCallbackURL: "/auth", locale: "ar",
    });
  });
  it("keeps recovery on the hosted first step instead of auto-submitting the email", () => {
    const options = getAuthOptions(" person@example.com ", "recovery");
    expect(options.loginHint).toBe("person@example.com");
    expect(options).not.toHaveProperty("loginMethod");
  });
  it("rejects invalid email for the sign-in form", () => {
    expect(() => getAuthOptions("not-an-email", "signin")).toThrow("اكتبي بريداً إلكترونياً صحيحاً.");
  });
  it("passes a syntactically valid fictitious email to sign-in", () => {
    expect(getAuthOptions("person@example.invalid", "signin")).toMatchObject({
      loginMethod: "email", loginHint: "person@example.invalid",
    });
  });
  it("passes the entered email to account creation", () => {
    expect(getAuthOptions("person@example.com", "signup")).toMatchObject({
      loginMethod: "email", loginHint: "person@example.com",
    });
  });
});