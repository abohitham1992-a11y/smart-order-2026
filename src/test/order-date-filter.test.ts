import { describe, expect, it } from "vitest";
import { matchesOrderDate, orderMoney } from "@/lib/order-money";

describe("order date filter", () => {
  const orders = [
    { id: "one", orderDate: "2026-12-26", bundle: { total: 100, qty: 2, currency: "SAR", shipping: 10 }, payments: [{ id: "p", amount: 40, currency: "SAR" }] },
    { id: "two", orderDate: "2026-12-25", bundle: { total: 200, qty: 1, currency: "SAR" } },
  ];
  it("keeps only the chosen order date for orders and shipments, not arrival date", () => {
    expect(orders.filter(o => matchesOrderDate(o, "2026-12-26")).map(o => o.id)).toEqual(["one"]);
    const shipments = [{ orderDate: "2026-12-26", expectedDate: "2027-01-01" }, { orderDate: "2026-12-25", expectedDate: "2026-12-26" }];
    expect(shipments.filter(s => matchesOrderDate(s, "2026-12-26"))).toEqual([shipments[0]]);
  });
  it("shows all existing records without a date filter, including undated records", () => {
    expect(matchesOrderDate({}, "")).toBe(true);
    expect(matchesOrderDate({}, "2026-12-26")).toBe(false);
    expect(orders.filter(o => matchesOrderDate(o, ""))).toHaveLength(2);
  });
  it("calculates all four cards from the selected orders only", () => {
    const selected = orders.filter(o => matchesOrderDate(o, "2026-12-26"));
    const metrics = selected.map(o => orderMoney(o, { fxRate: 412, usdRate: 3.83 }, "SAR"));
    expect(selected).toHaveLength(1);
    expect(metrics.reduce((n, m) => n + m.totalAmount, 0)).toBe(100);
    expect(metrics.reduce((n, m) => n + m.paidAmount, 0)).toBe(40);
    expect(metrics.reduce((n, m) => n + m.remainingAmount, 0)).toBe(60);
    expect(metrics.reduce((n, m) => n + m.shippingCost, 0)).toBe(10);
    expect(orders.filter(o => matchesOrderDate(o, "2026-12-24"))).toHaveLength(0);
  });
});