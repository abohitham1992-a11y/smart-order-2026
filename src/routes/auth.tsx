import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import type { AuthResult } from "@lovable.dev/lovable-auth-js";

import { BrandHeader } from "@/components/BrandHeader";
import { lovable } from "@/integrations/lovable-client";
import { getAuthOptions, type AuthAction } from "@/lib/auth-flow";

const TITLE = "تسجيل الدخول — مدير طلبات شي إن";
const DESCRIPTION = "سجّلي الدخول ببريدك وكلمة المرور لإدارة طلباتك وشحناتك وصورك الخاصة.";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { error?: string; error_description?: string } => {
    const error = s["error"];
    const description = s["error_description"];
    return {
      ...(typeof error === "string" ? { error } : {}),
      ...(typeof description === "string" ? { error_description: description } : {}),
    };
  },
  beforeLoad: ({ context }) => {
    // Already signed in: go straight to the app.
    if (context.session) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<AuthAction | null>(null);

  const failed = search.error
    ? search.error === "access_denied"
      ? "لم يُسمح لهذا الحساب بالدخول."
      : "لم يكتمل تسجيل الدخول، حاولي مرة أخرى."
    : "";

  const onError = (e: { name?: string; message?: string }) => {
    setPending(null);
    if (e.name === "AbortError") return;
    setError(e.message || "تعذر إتمام العملية، حاولي مرة أخرى");
  };

  const onResult = (result: AuthResult) => {
    setPending(null);
    if (result.error) {
      onError(result.error);
      return;
    }
    void router.invalidate();
  };

  const startAuth = (action: AuthAction) => {
    try {
      const options = getAuthOptions(email, action);
      setError("");
      setPending(action);
      // Start immediately from the user's action so the browser allows the popup.
      const request = action === "signup" ? lovable.auth.signUp(options) : lovable.auth.signIn(options);
      void request.then(onResult).catch(onError);
    } catch (error) {
      onError(error instanceof Error ? error : { message: "تعذر فتح صفحة الدخول، حاولي مرة أخرى." });
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startAuth("signin");
  };

  return (
    <div className="account-page auth-page">
      <div className="account-card auth-card">
        <BrandHeader />
        <h2 className="account-title auth-title">تسجيل الدخول</h2>
        <p className="account-text auth-intro">
          ادخلي بإيميلك لتظهر لك طلباتك وصورك الخاصة على أي جهاز. كلمة المرور تُكتب بأمان في
          الخطوة التالية، ويصل طلب اعتماد الحساب الجديد إلى المسؤول.
        </p>
        {failed ? (
          <div className="account-note error" role="alert">
            {failed}
            {search.error_description ? <div dir="auto">{search.error_description}</div> : null}
          </div>
        ) : null}
        {error ? (
          <div className="account-note error" role="alert">
            {error}
          </div>
        ) : null}
        <form className="account-form auth-form" onSubmit={submit}>
          <div className="field auth-field">
            <label htmlFor="auth-email">البريد الإلكتروني</label>
            <input
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              placeholder="name@example.com"
              maxLength={255}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary auth-submit"
            aria-busy={pending === "signin"}
          >
            {pending === "signin" ? "جارٍ فتح الدخول…" : "دخول"}
          </button>
        </form>
        <div className="account-links auth-links">
          <button
            type="button"
            className="account-link"
            aria-busy={pending === "signup"}
            onClick={() => startAuth("signup")}
          >
            {pending === "signup" ? "جارٍ فتح إنشاء الحساب…" : "ليس لديك حساب؟ أنشئي حساباً"}
          </button>
          <button type="button" className="account-link" aria-busy={pending === "recovery"} onClick={() => startAuth("recovery")}>
            {pending === "recovery" ? "جارٍ فتح استعادة كلمة المرور…" : "نسيت كلمة المرور"}
          </button>
        </div>
        <p className="account-text">
          لإنشاء حساب أو استعادة كلمة المرور، يمكنك فتح الرابط دون كتابة البريد هنا.
          لاستعادة كلمة المرور، اختاري «نسيت كلمة المرور» في صفحة الدخول التالية؛ يلزم بريد يستقبل الرسائل.
        </p>
      </div>
    </div>
  );
}
