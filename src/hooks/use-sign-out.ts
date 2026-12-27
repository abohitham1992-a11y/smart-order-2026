import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { lovable } from "@/integrations/lovable-client";

export function useSignOut() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return async () => {
    // Let queued saves reach the account before the session goes away.
    await window.sheinCloud?.idle();
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await lovable.auth.signOut({ callbackURL: "/auth" });
    if (error) console.error(error);
    await router.invalidate();
  };
}
