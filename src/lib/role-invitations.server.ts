import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Only the authenticated identity supplied by the sign-in hook can redeem an invitation. */
export async function applyRoleInvitation(user: { id: string; email?: string | null }) {
  if (!user.email) return;
  const { error } = await supabaseAdmin.rpc("consume_role_invitation", {
    _user_id: user.id,
    _email: user.email.toLowerCase(),
  });
  if (error) throw error;
}