import { IdentityError } from "@lovableapis/identity";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { getIdentity } from "./identity.server";

const BUCKET = "merchant-images";
const BATCH = 1000;

async function removeImages(userId: string) {
  // Removing a batch shifts the listing, so always ask for the first page until it is empty.
  for (;;) {
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).list(userId, { limit: BATCH });
    if (error) throw error;
    if (data.length === 0) return;
    const paths = data.map((file) => `${userId}/${file.name}`);
    const removed = await supabaseAdmin.storage.from(BUCKET).remove(paths);
    if (removed.error) throw removed.error;
    if (removed.data.length === 0) throw new Error("images could not be removed");
  }
}

export async function isAdminAccount(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** Removes a merchant's sign-in, profile, orders, shipments, settings and images. The caller must be verified first. */
export async function deleteMerchantAccount(userId: string) {
  // Lock the account first so a phone still signed in cannot save while its data is removed.
  const locked = await supabaseAdmin
    .from("profiles")
    .update({ status: "suspended" })
    .eq("id", userId);
  if (locked.error) throw locked.error;

  // Keep the suspended profile visible for a retry if identity or data cleanup fails.
  try {
    await getIdentity().deleteUser(userId);
  } catch (error) {
    if (!(error instanceof IdentityError && error.code === "NOT_FOUND")) throw error;
  }

  await removeImages(userId);
  for (const table of ["orders", "shipments", "user_settings"] as const) {
    const { error } = await supabaseAdmin.from(table).delete().eq("user_id", userId);
    if (error) throw error;
  }

  const notes = await supabaseAdmin.from("account_notes").delete().eq("user_id", userId);
  if (notes.error) throw notes.error;
  const roles = await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
  if (roles.error) throw roles.error;
  const leftover = await supabaseAdmin.from("profiles").delete().eq("id", userId);
  if (leftover.error) throw leftover.error;
}
