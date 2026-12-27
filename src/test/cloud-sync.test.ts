import { describe, expect, it, vi } from "vitest";

const writes = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ upsert: writes.upsert }),
} }));

import { createCloudSync, stableStringify } from "@/lib/cloud-sync";

// A row counts as changed, and gets rewritten, only when this text differs from what was last
// loaded. The database returns keys in its own order, so order must never count as a change;
// otherwise one phone would rewrite every order and undo edits made on another phone.
describe("stableStringify", () => {
  it("gives the same text whatever order the keys arrive in", () => {
    const local = { id: "ord_1", customerName: "أم خالد", bundle: { paid: 100, remaining: 50 }, images: ["sb:u/a.jpg"] };
    const fromDatabase = { images: ["sb:u/a.jpg"], bundle: { remaining: 50, paid: 100 }, customerName: "أم خالد", id: "ord_1" };

    expect(stableStringify(local)).toBe(stableStringify(fromDatabase));
  });

  it("sees a real edit as a change", () => {
    expect(stableStringify({ id: "ord_1", bundle: { paid: 100 } })).not.toBe(
      stableStringify({ id: "ord_1", bundle: { paid: 150 } }),
    );
  });

  it("keeps the order of images, which the merchant chose", () => {
    expect(stableStringify({ images: ["a", "b"] })).not.toBe(stableStringify({ images: ["b", "a"] }));
  });
});

it("does not confirm an import saved when Cloud rejected the write, and allows retry", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    writes.upsert.mockResolvedValueOnce({ error: new Error("offline") });
    const sync = createCloudSync("target", vi.fn());
    const state = { orders: [], shipments: [], fxRate: 412, usdRate: 3.83,
      displayCurrency: "SAR", notificationsEnabled: false, activityLogs: [] };
    sync.save(state);
    await expect(sync.idle()).rejects.toThrow("تعذر حفظ التغييرات");
    writes.upsert.mockResolvedValueOnce({ error: null });
    sync.save(state);
    await expect(sync.idle()).resolves.toBeUndefined();
  } finally {
    consoleError.mockRestore();
  }
});
