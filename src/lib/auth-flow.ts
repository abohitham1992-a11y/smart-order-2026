import { z } from "zod";

export type AuthAction = "signin" | "signup" | "recovery";
const emailSchema = z.string().trim().email().max(255);

/** Links can open hosted account steps even before the visitor enters an email. */
export function getAuthOptions(email: string, action: AuthAction) {
  const parsed = emailSchema.safeParse(email);
  if (action === "signin" && !parsed.success) {
    throw new Error("اكتبي بريداً إلكترونياً صحيحاً.");
  }
  return {
    callbackURL: "/",
    errorCallbackURL: "/auth",
    locale: "ar",
    // Recovery must not auto-submit the identifier and skip the hosted first step.
    ...(parsed.success ? {
      loginHint: parsed.data,
      ...(action !== "recovery" ? { loginMethod: "email" as const } : {}),
    } : {}),
  };
}