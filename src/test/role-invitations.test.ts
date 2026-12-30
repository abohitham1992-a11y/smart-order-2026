import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: mocks }));
import { applyRoleInvitation } from "@/lib/role-invitations.server";

describe("Administrator invitation", () => {
  beforeEach(() => { mocks.rpc.mockReset(); mocks.rpc.mockResolvedValue({ error: null }); });
  it("matches the chosen administrator email without case sensitivity", async () => {
    await applyRoleInvitation({ id: "signed-in-owner", email: "Abu.hitham.1992@gmail.com", emailVerified: true });
    expect(mocks.rpc).toHaveBeenCalledWith("consume_role_invitation", {
      _user_id: "signed-in-owner", _email: "abu.hitham.1992@gmail.com",
    });
  });
  it("does not redeem an invitation for an identity without an email", async () => {
    await applyRoleInvitation({ id: "test-account" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([false, undefined])("does not grant a reserved role with unverified email (%s)", async (emailVerified) => {
    await applyRoleInvitation({
      id: "unverified-account", email: "Abu.hitham.1992@gmail.com",
      ...(emailVerified === undefined ? {} : { emailVerified }),
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("refuses sign-in when the atomic invitation operation fails", async () => {
    mocks.rpc.mockResolvedValue({ error: new Error("invitation unavailable") });
    await expect(applyRoleInvitation({ id: "owner", email: "Abu.hitham.1992@gmail.com", emailVerified: true })).rejects.toThrow("invitation unavailable");
  });
});