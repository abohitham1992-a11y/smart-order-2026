// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  events: [] as string[],
  deleteUser: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/identity.server", () => ({
  getIdentity: () => ({ deleteUser: mocks.deleteUser }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: { from: () => ({ list: mocks.list, remove: mocks.remove }) },
    from: (table: string) => ({
      update: () => ({ eq: async () => {
        mocks.events.push(`lock:${table}`); return { error: null };
      } }),
      delete: () => ({ eq: async () => {
        mocks.events.push(`delete:${table}`); return { error: null };
      } }),
    }),
  },
}));

import { deleteMerchantAccount } from "@/lib/account-delete.server";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.events.length = 0;
  mocks.deleteUser.mockImplementation(async () => { mocks.events.push("identity"); });
  mocks.list.mockResolvedValue({ data: [], error: null });
  mocks.remove.mockResolvedValue({ data: [{ name: "photo.png" }], error: null });
});

describe("merchant deletion cleanup", () => {
  it("removes images and all merchant data, keeping the profile until the last step", async () => {
    mocks.list.mockResolvedValueOnce({ data: [{ name: "photo.png" }], error: null });
    await deleteMerchantAccount("merchant");
    expect(mocks.remove).toHaveBeenCalledWith(["merchant/photo.png"]);
    expect(mocks.events).toEqual([
      "lock:profiles", "identity", "delete:orders", "delete:shipments",
      "delete:user_settings", "delete:account_notes", "delete:user_roles", "delete:profiles",
    ]);
  });
  it("retains the profile and data when sign-in account deletion fails", async () => {
    mocks.deleteUser.mockRejectedValue(new Error("unavailable"));
    await expect(deleteMerchantAccount("merchant")).rejects.toThrow("unavailable");
    expect(mocks.events).toEqual(["lock:profiles"]);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("retains the profile for retry when image cleanup fails", async () => {
    mocks.list.mockResolvedValue({ data: [], error: new Error("storage unavailable") });
    await expect(deleteMerchantAccount("merchant")).rejects.toThrow("storage unavailable");
    expect(mocks.events).not.toContain("delete:profiles");
  });
});