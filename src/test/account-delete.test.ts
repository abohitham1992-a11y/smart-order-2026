import { describe, expect, it } from "vitest";

import { deletionRefusal } from "@/lib/account";
import { accountDeletionInput } from "@/lib/account-delete";

describe("deleting accounts", () => {
  it("requires explicit confirmation before deleting", () => {
    const id = "aabbccdd-1234-4234-8234-123456789abc";
    expect(accountDeletionInput.safeParse({ id }).success).toBe(false);
    expect(accountDeletionInput.safeParse({ id, confirmed: false }).success).toBe(false);
    expect(accountDeletionInput.safeParse({ id, confirmed: true }).success).toBe(true);
  });
  it("lets the admin delete a merchant", () => {
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "m", targetIsAdmin: false }),
    ).toBeNull();
  });

  it("refuses a merchant deleting any account", () => {
    expect(
      deletionRefusal({ callerIsAdmin: false, callerId: "m", targetId: "x", targetIsAdmin: false }),
    ).not.toBeNull();
  });

  it("never deletes the admin account", () => {
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "a", targetIsAdmin: false }),
    ).not.toBeNull();
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "b", targetIsAdmin: true }),
    ).not.toBeNull();
  });
});
