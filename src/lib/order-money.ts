// Money rules of an order: its payments ledger, what is paid and what is left, the fulfilment
// status and the customer's invoice. Every conversion uses the rates passed in (the two the
// merchant types at the top of the page); no rate is ever stored on an order or a payment.
import type { SheinItem } from "./cloud-sync";
import { isRecord, toNumber } from "./plain";

export type Currency = "SAR" | "YER" | "USD";
export interface Rates {
  fxRate: number;
  usdRate: number;
}
export interface Payment {
  id: string;
  amount: number;
  currency: Currency;
  date: string;
  note: string;
}
export type PaymentState = "paid" | "partial" | "unpaid";

export const FULFILLMENT_STATUSES = [
  { key: "pending_upload", label: "بانتظار الرفع", badge: "b-partial", icon: "⏳" },
  { key: "uploaded", label: "مرفوع", badge: "b-sky", icon: "⬆️" },
  { key: "purchased", label: "تم الشراء", badge: "b-purple", icon: "🛒" },
  { key: "shipping", label: "في الشحن", badge: "b-sky", icon: "🚚" },
  { key: "arrived", label: "وصل", badge: "b-paid", icon: "✓" },
  { key: "cancelled", label: "ملغي", badge: "b-unpaid", icon: "✕" },
] as const;
export type FulfillmentKey = (typeof FULFILLMENT_STATUSES)[number]["key"];

const num = toNumber;

// Date filters use the recorded order date, never arrival or payment dates.
export function matchesOrderDate(item: { orderDate?: unknown }, selectedDate: string): boolean {
  return !selectedDate || item.orderDate === selectedDate;
}

export function matchesOrderDateRange(item: { orderDate?: unknown }, start: string, end: string): boolean {
  if (!start && !end) return true;
  const date = item.orderDate;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return (!start || date >= start) && (!end || date <= end);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function tidy(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function normalizeCurrency(value: unknown): Currency {
  return value === "YER" || value === "USD" ? value : "SAR";
}

/** Through the Saudi riyal: 1 SAR = fxRate YER, 1 USD = usdRate SAR. */
export function convertAmount(amount: unknown, from: Currency, to: Currency, rates: Rates): number {
  const value = num(amount);
  if (from === to) return value;
  const fx = rates.fxRate > 0 ? rates.fxRate : 412;
  const usd = rates.usdRate > 0 ? rates.usdRate : 3.83;
  const inSar = from === "YER" ? value / fx : from === "USD" ? value * usd : value;
  return to === "YER" ? inSar * fx : to === "USD" ? inSar / usd : inSar;
}

export function fulfillmentOf(order: SheinItem) {
  const key = order["fulfillment"];
  return FULFILLMENT_STATUSES.find((s) => s.key === key) ?? FULFILLMENT_STATUSES[0];
}

/**
 * The order's payments. An order saved before the ledger existed has one "paid" figure: it
 * reads as a single payment in the order's currency, so nothing is lost.
 */
export function orderPayments(order: SheinItem): Payment[] {
  const bundle = record(order["bundle"]);
  const currency = normalizeCurrency(bundle["currency"]);
  const stored = order["payments"];
  if (Array.isArray(stored)) {
    return stored.flatMap((entry, index) => {
      const p = record(entry);
      const amount = num(p["amount"]);
      if (!(amount > 0)) return [];
      return [
        {
          id: text(p["id"]) || `pay_${index}`,
          amount,
          currency: normalizeCurrency(p["currency"] ?? currency),
          date: text(p["date"]),
          note: text(p["note"]),
        },
      ];
    });
  }
  const paid = num(bundle["paid"]);
  if (!(paid > 0)) return [];
  return [{ id: "pay_legacy", amount: paid, currency, date: text(order["orderDate"]), note: "" }];
}

/** What the customer owes for the order, in the order's own currency. */
export function orderTotal(order: SheinItem): number {
  const bundle = record(order["bundle"]);
  if (bundle["total"] !== undefined && bundle["total"] !== null) return num(bundle["total"]);
  return num(bundle["paid"]) + num(bundle["remaining"]);
}

export interface OrderMoney {
  currency: Currency;
  qty: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  shippingCost: number;
  /** The merchant's own purchase cost; never shown to the customer. */
  purchaseCost: number;
  hasCost: boolean;
  /** Total minus purchase cost; null until a cost is entered. */
  netProfit: number | null;
  paymentState: PaymentState;
}

/** Everything in `target` (the order's own currency when omitted), at today's rates. */
export function orderMoney(order: SheinItem, rates: Rates, target?: Currency): OrderMoney {
  const bundle = record(order["bundle"]);
  const currency = normalizeCurrency(bundle["currency"]);
  const to = target ?? currency;
  const totalAmount = tidy(convertAmount(orderTotal(order), currency, to, rates));
  const paidAmount = tidy(
    orderPayments(order).reduce((sum, p) => sum + convertAmount(p.amount, p.currency, to, rates), 0),
  );
  const remainingAmount = Math.max(0, tidy(totalAmount - paidAmount));
  const cost = num(bundle["purchaseCost"]);
  const hasCost = cost > 0;
  const purchaseCost = tidy(
    convertAmount(cost, normalizeCurrency(bundle["purchaseCostCurrency"] ?? currency), to, rates),
  );
  const settled = remainingAmount < 0.005;
  const paymentState: PaymentState =
    totalAmount > 0 && settled ? "paid" : paidAmount > 0 && !settled ? "partial" : "unpaid";
  return {
    currency,
    qty: Math.max(1, Math.trunc(num(bundle["qty"])) || 1),
    totalAmount,
    paidAmount,
    remainingAmount,
    shippingCost: tidy(convertAmount(bundle["shipping"], currency, to, rates)),
    purchaseCost,
    hasCost,
    netProfit: hasCost ? tidy(totalAmount - purchaseCost) : null,
    paymentState,
  };
}

export function formatMoney(amount: unknown, currency: Currency): string {
  const rounded = Math.round(num(amount) * 100) / 100;
  const formatted = rounded.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency === "USD" ? "$" : currency === "SAR" ? "ر.س" : "ر.ي"}`;
}

/** The text sent to the customer. The purchase cost and the profit must never appear here. */
export function invoiceLines(order: SheinItem, rates: Rates, display: Currency): string[] {
  const bundle = record(order["bundle"]);
  const m = orderMoney(order, rates, display);
  const lines = [
    `مرحباً ${text(order["customerName"]) || "عزيزتي"} ✨`,
    "تفاصيل طلبكِ من شي إن:",
    "------------------------",
  ];
  if (text(bundle["code"])) lines.push(`كود القطع: ${text(bundle["code"])}`);
  if (text(bundle["tracking"])) lines.push(`رقم التتبع / الطلب: ${text(bundle["tracking"])}`);
  lines.push(`حالة الطلب: ${fulfillmentOf(order).label}`);
  lines.push(`عدد القطع: ${m.qty}`);
  if (text(bundle["description"])) lines.push(`وصف القطع: ${text(bundle["description"])}`);
  lines.push("------------------------");
  const payments = orderPayments(order);
  if (payments.length) {
    lines.push("الدفعات:");
    for (const p of payments) {
      const equal =
        p.currency === display
          ? ""
          : ` = ${formatMoney(convertAmount(p.amount, p.currency, display, rates), display)}`;
      const details = [p.date, p.note].filter(Boolean).join(" - ");
      lines.push(`• ${formatMoney(p.amount, p.currency)}${equal}${details ? ` (${details})` : ""}`);
    }
  }
  lines.push(`المدفوع: ${formatMoney(m.paidAmount, display)}`);
  lines.push(`الباقي من الدفع: ${formatMoney(m.remainingAmount, display)}`);
  lines.push(`تكلفة شحن القطع: ${formatMoney(m.shippingCost, display)}`);
  lines.push(`إجمالي المبلغ: ${formatMoney(m.totalAmount, display)}`);
  if (text(order["notes"])) lines.push(`ملاحظة: ${text(order["notes"])}`);
  return lines;
}
