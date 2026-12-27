import { describe, expect, it } from "vitest";

import { invoiceLines, orderMoney, orderPayments } from "@/lib/order-money";

const rates = { fxRate: 412, usdRate: 3.83 };

describe("payments ledger", () => {
  const order = {
    id: "ord_1",
    customerName: "أم خالد",
    bundle: { currency: "SAR", total: 500, qty: 2 },
    payments: [
      { id: "p1", amount: 100, currency: "SAR", date: "2026-12-01", note: "كاش" },
      { id: "p2", amount: 41200, currency: "YER", date: "2026-12-05", note: "تحويل" },
      { id: "p3", amount: 10, currency: "USD", date: "2026-12-09", note: "" },
    ],
  };

  it("adds up payments in different currencies and leaves the rest as remaining", () => {
    const m = orderMoney(order, rates, "SAR");
    expect(m.totalAmount).toBe(500);
    expect(m.paidAmount).toBeCloseTo(100 + 100 + 38.3, 6);
    expect(m.remainingAmount).toBeCloseTo(261.7, 6);
    expect(m.paymentState).toBe("partial");
  });

  it("follows the rates at the top of the page, not the rate on the day of the payment", () => {
    const m = orderMoney(order, { fxRate: 400, usdRate: 3.75 }, "SAR");
    expect(m.paidAmount).toBeCloseTo(100 + 103 + 37.5, 6);
  });

  it("counts the order as paid once the payments cover the total", () => {
    const paid = { ...order, payments: [...order.payments, { id: "p4", amount: 261.7, currency: "SAR" }] };
    const m = orderMoney(paid, rates, "SAR");
    expect(m.remainingAmount).toBe(0);
    expect(m.paymentState).toBe("paid");
  });

  it("keeps an order saved before the ledger existed: paid 80, remaining 60", () => {
    const old = { id: "old", orderDate: "2026-11-01", bundle: { currency: "SAR", paid: 80, remaining: 60 } };
    expect(orderPayments(old)).toEqual([
      { id: "pay_legacy", amount: 80, currency: "SAR", date: "2026-11-01", note: "" },
    ]);
    const m = orderMoney(old, rates);
    expect([m.paidAmount, m.remainingAmount, m.totalAmount]).toEqual([80, 60, 140]);
  });
});

describe("purchase cost", () => {
  const order = {
    id: "ord_2",
    customerName: "سارة",
    bundle: { currency: "SAR", total: 300, purchaseCost: 50, purchaseCostCurrency: "USD" },
    payments: [],
  };

  it("estimates net profit as the total minus the purchase cost", () => {
    const m = orderMoney(order, rates, "SAR");
    expect(m.purchaseCost).toBeCloseTo(191.5, 6);
    expect(m.netProfit).toBeCloseTo(108.5, 6);
  });

  it("shows no profit until a cost is entered", () => {
    expect(orderMoney({ id: "x", bundle: { total: 300 } }, rates).netProfit).toBeNull();
  });

  it("never reaches the customer's invoice", () => {
    const invoice = invoiceLines(order, rates, "SAR").join("\n");
    expect(invoice).not.toMatch(/تكلفة الشراء|ربح|191|108/);
    expect(invoice).toContain("إجمالي المبلغ: 300 ر.س");
  });
});
