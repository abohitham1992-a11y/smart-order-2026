import { SignInButton, SignUpButton } from "@lovable.dev/lovable-auth-js";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { BrandHeader } from "@/components/BrandHeader";
import { lovable } from "@/integrations/lovable-client";

const TITLE = "تسجيل الدخول — مدير طلبات شي إن";
const DESCRIPTION = "سجّلي الدخول بإيميلك لإدارة طلباتك وشحناتك وصورك الخاصة.";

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
  const [error, setError] = useState("");

  const failed = search.error
    ? search.error === "access_denied"
      ? "لم يُسمح لهذا الحساب بالدخول."
      : "لم يكتمل تسجيل الدخول، حاولي مرة أخرى."
    : "";
  const onSignedIn = () => {
    void router.invalidate();
  };
  const onError = (e: { name?: string; message?: string }) => {
    if (e.name === "AbortError") return;
    setError(e.message || "تعذر إتمام العملية، حاولي مرة أخرى");
  };

  return (
    <div className="account-page">
      <div className="account-card">
        <BrandHeader />
        <h2 className="account-title">تسجيل الدخول</h2>
        <p className="account-text">
          ادخلي بإيميلك لتظهر لك طلباتك وصورك الخاصة على أي جهاز. بعد إنشاء الحساب تدخلين مباشرة،
          ويصل طلب اعتمادك إلى المسؤول تلقائياً.
        </p>
        {failed ? (
          <div className="account-note error">
            {failed}
            {search.error_description ? <div dir="auto">{search.error_description}</div> : null}
          </div>
        ) : null}
        {error ? <div className="account-note error">{error}</div> : null}
        <div className="account-form">
          <SignInButton
            client={lovable.auth}
            callbackURL="/"
            errorCallbackURL="/auth"
            locale="ar"
            onSignedIn={onSignedIn}
            onError={onError}
          >
            <button type="button" className="btn btn-primary">
              دخول
            </button>
          </SignInButton>
          <SignUpButton
            client={lovable.auth}
            callbackURL="/"
            errorCallbackURL="/auth"
            locale="ar"
            onSignedIn={onSignedIn}
            onError={onError}
          >
            <button type="button" className="btn">
              ليس لديك حساب؟ أنشئي حساباً
            </button>
          </SignUpButton>
        </div>
        <p className="account-text">نسيتِ كلمة المرور؟ اضغطي «دخول» ثم اختاري «نسيت كلمة المرور».</p>
      </div>
    </div>
  );
}
