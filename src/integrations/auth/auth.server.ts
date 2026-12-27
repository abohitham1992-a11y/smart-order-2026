// Created by the Lovable Auth integration. Edit to tune SDK options; it is
// only re-created when deleted.
import { createAuthServer, type AuthServer } from "@lovable.dev/lovable-auth-js/server";

import { AUTH_SETUP } from "@/integrations/auth/setup";

let instance: AuthServer | null = null;

export function getAuth(): AuthServer {
  if (!instance) {
    instance = createAuthServer({
      setup: AUTH_SETUP,
      trustRequestOrigin: true,
      errorURL: "/auth",
      hooks: {
        session: {
          create: {
            // Runs on every sign-in: a new account gets its profile row, which also records the
            // approval request for the master. An existing row is left untouched.
            before: async ({ user }) => {
              const { applyRoleInvitation } = await import("@/lib/role-invitations.server");
              await applyRoleInvitation(user);
              try {
                const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
                const { error } = await supabaseAdmin.from("profiles").upsert(
                  {
                    id: user.id,
                    email: (user.email ?? "").toLowerCase(),
                    approval_requested_at: new Date().toISOString(),
                  },
                  { onConflict: "id", ignoreDuplicates: true },
                );
                if (error) console.error("Could not create the account profile", error);
              } catch (error) {
                console.error("Could not create the account profile", error);
              }
            },
          },
        },
      },
    });
  }
  return instance;
}
