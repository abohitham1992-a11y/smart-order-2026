// Builds the readable Excel copy of the merchant's orders and shipments. The JSON backup stays
// the restorable copy; this file never carries image data, only how many photos a row has.
import type { Workbook, Worksheet } from "exceljs";

import type { SheinItem, SheinState } from "./cloud-sync";
import { orderMoney, type PaymentState } from "./order-money";
import { isRecord, pad2, toNumber } from "./plain";

type Cell = string | number;
type Currency = "SAR" | "YER" | "USD";

const CURRENCIES: Currency[] = ["SAR", "YER", "USD"];
const CURRENCY_LABEL: Record<Currency, string> = {
  SAR: "ريال سعودي (SAR)",
  YER: "ريال يمني (YER)",
  USD: "دولار أمريكي (USD)",
};

export const ORDER_HEADERS = [
  "رقم الطلب",
  "اسم الزبونة",
  "الهاتف",
  "تاريخ الطلب",
  "التاريخ المتوقع",
  "الحالة",
  "العملة",
  "المدفوع",
  "الباقي",
  "الشحن",
  "الإجمالي",
  "رقم التتبع",
  "عدد القطع",
  "الوصف/الملاحظات",
  "عدد الصور المرفقة",
];
export const SHIPMENT_HEADERS = [
  "رقم الشحنة",
  "رقم الطلب المرتبط",
  "اسم الزبونة",
  "الحالة",
  "عدد القطع",
  "عدد الصور المرفقة",
];
export const SUMMARY_HEADERS = [
  "العملة",
  "إجمالي الطلبات",
  "إجمالي القطع",
  "إجمالي المدفوع",
  "إجمالي الباقي",
  "إجمالي الشحن",
];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

const amount = toNumber;

function pieces(value: unknown): number {
  return Math.max(1, Math.trunc(amount(value)) || 1);
}

function imageCount(item: SheinItem): number {
  return Array.isArray(item.images) ? item.images.length : 0;
}

function currencyOf(value: unknown): Currency {
  return value === "YER" || value === "USD" ? value : "SAR";
}

function bundleOf(order: SheinItem): Record<string, unknown> {
  const b = order["bundle"];
  return isRecord(b) ? b : {};
}

const PAYMENT_LABEL: Record<PaymentState, string> = {
  paid: "مدفوع بالكامل",
  partial: "مدفوع جزئياً",
  unpaid: "غير مدفوع",
};

export interface ExcelTables {
  orders: Cell[][];
  shipments: Cell[][];
  summary: Cell[][];
  rates: [string, Cell][];
}

export function buildExcelTables(state: SheinState, now: Date): ExcelTables {
  const orders = Array.isArray(state.orders) ? state.orders : [];
  const shipments = Array.isArray(state.shipments) ? state.shipments : [];
  const totals = new Map<Currency, { count: number; qty: number; paid: number; remaining: number; shipping: number }>(
    CURRENCIES.map((c) => [c, { count: 0, qty: 0, paid: 0, remaining: 0, shipping: 0 }]),
  );
  // A shipment belongs to the order that carries the same tracking number.
  const orderByTracking = new Map<string, SheinItem>();

  const rates = {
    fxRate: state.fxRate > 0 ? state.fxRate : 412,
    usdRate: state.usdRate > 0 ? state.usdRate : 3.83,
  };
  const orderRows = orders.map((order) => {
    const b = bundleOf(order);
    const currency = currencyOf(b["currency"]);
    // Paid and remaining come from the payments ledger, in the order's own currency at today's rates.
    const money = orderMoney(order, rates);
    const paid = money.paidAmount;
    const remaining = money.remainingAmount;
    const shipping = amount(b["shipping"]);
    const qty = pieces(b["qty"]);
    const tracking = text(b["tracking"]);
    if (tracking && !orderByTracking.has(tracking.toLowerCase())) {
      orderByTracking.set(tracking.toLowerCase(), order);
    }
    const sum = totals.get(currency);
    if (sum) {
      sum.count += 1;
      sum.qty += qty;
      sum.paid += paid;
      sum.remaining += remaining;
      sum.shipping += shipping;
    }
    const description = [text(b["code"]), text(b["description"]), text(order["notes"])]
      .filter(Boolean)
      .join(" — ");
    return [
      text(order.id),
      text(order["customerName"]),
      text(order["customerPhone"]),
      text(order["orderDate"]),
      text(order["expectedDate"]),
      PAYMENT_LABEL[money.paymentState],
      currency,
      paid,
      remaining,
      shipping,
      money.totalAmount,
      tracking,
      qty,
      description,
      imageCount(order),
    ];
  });

  const shipmentRows = shipments.map((shipment) => {
    const linked = orderByTracking.get(text(shipment["tracking"]).toLowerCase());
    return [
      text(shipment.id),
      linked ? text(linked.id) : "",
      linked ? text(linked["customerName"]) : "",
      text(shipment["status"]) || "قيد التجهيز",
      pieces(shipment["qty"]),
      imageCount(shipment),
    ];
  });

  const summary = CURRENCIES.map((c) => {
    const t = totals.get(c) ?? { count: 0, qty: 0, paid: 0, remaining: 0, shipping: 0 };
    return [CURRENCY_LABEL[c], t.count, t.qty, t.paid, t.remaining, t.shipping];
  });

  const { fxRate, usdRate } = rates;
  const pad = pad2;
  const exportedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  return {
    orders: orderRows,
    shipments: shipmentRows,
    summary,
    rates: [
      ["1 ريال سعودي = ريال يمني", fxRate],
      ["1 دولار أمريكي = ريال سعودي", usdRate],
      ["1 دولار أمريكي = ريال يمني", fxRate * usdRate],
      ["تاريخ التصدير", exportedAt],
    ],
  };
}

export function excelFileName(now: Date): string {
  const pad = pad2;
  return `shein-orders-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.xlsx`;
}

const HEADER_FILL = "FF177245";
const SECTION_FILL = "FFE8F5EE";
const MAX_WIDTH = 60;

function styleHeader(sheet: Worksheet, rowNumber: number, columns: number) {
  const row = sheet.getRow(rowNumber);
  row.height = 24;
  for (let c = 1; c <= columns; c++) {
    const cell = row.getCell(c);
    cell.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FF0F5132" } } };
  }
}

function styleValue(sheet: Worksheet, rowNumber: number, column: number, value: Cell) {
  const cell = sheet.getRow(rowNumber).getCell(column);
  if (typeof value === "number") {
    // "#,##0.##" leaves a stray dot after whole numbers, so those get the plain grouping format.
    cell.numFmt = Number.isInteger(value) ? "#,##0" : "#,##0.##";
    cell.alignment = { horizontal: "center", vertical: "middle" };
  } else {
    cell.alignment = { horizontal: "right", vertical: "middle", wrapText: true, readingOrder: "rtl" };
  }
}

function displayLength(value: Cell): number {
  if (typeof value === "number") {
    return value.toLocaleString("en-US", { maximumFractionDigits: 2 }).length;
  }
  return Math.max(...value.split("\n").map((line) => line.length), 0);
}

function fitColumns(sheet: Worksheet, rows: Cell[][]) {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((value, i) => {
      widths[i] = Math.max(widths[i] ?? 0, displayLength(value));
    });
  }
  widths.forEach((w, i) => {
    // Arabic glyphs and the bold header run wider than the character count suggests.
    sheet.getColumn(i + 1).width = Math.min(MAX_WIDTH, Math.max(10, Math.ceil(w * 1.25) + 4));
  });
}

function addTable(sheet: Worksheet, headers: string[], rows: Cell[][]) {
  sheet.addRow(headers);
  styleHeader(sheet, 1, headers.length);
  rows.forEach((row, i) => {
    sheet.addRow(row);
    row.forEach((value, c) => styleValue(sheet, i + 2, c + 1, value));
  });
  sheet.views = [{ state: "frozen", ySplit: 1, rightToLeft: true }];
}

export function fillWorkbook(workbook: Workbook, state: SheinState, now: Date): Workbook {
  const tables = buildExcelTables(state, now);
  workbook.created = now;

  const orders = workbook.addWorksheet("الطلبات");
  addTable(orders, ORDER_HEADERS, tables.orders);
  fitColumns(orders, [ORDER_HEADERS, ...tables.orders]);
  if (tables.orders.length) {
    orders.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ORDER_HEADERS.length } };
  }

  const shipments = workbook.addWorksheet("الشحنات");
  addTable(shipments, SHIPMENT_HEADERS, tables.shipments);
  fitColumns(shipments, [SHIPMENT_HEADERS, ...tables.shipments]);

  const summary = workbook.addWorksheet("الملخص");
  addTable(summary, SUMMARY_HEADERS, tables.summary);
  const ratesTitleRow = tables.summary.length + 3;
  summary.getRow(ratesTitleRow).values = ["أسعار الصرف وقت التصدير", "القيمة"];
  styleHeader(summary, ratesTitleRow, 2);
  tables.rates.forEach(([label, value], i) => {
    const rowNumber = ratesTitleRow + 1 + i;
    summary.getRow(rowNumber).values = [label, value];
    styleValue(summary, rowNumber, 1, label);
    styleValue(summary, rowNumber, 2, value);
    const labelCell = summary.getRow(rowNumber).getCell(1);
    labelCell.font = { bold: true };
    labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SECTION_FILL } };
    if (typeof value === "string") {
      summary.getRow(rowNumber).getCell(2).alignment = { horizontal: "center", vertical: "middle" };
    }
  });
  fitColumns(summary, [
    SUMMARY_HEADERS,
    ...tables.summary,
    ["أسعار الصرف وقت التصدير", "القيمة"],
    ...tables.rates,
  ]);

  return workbook;
}

/** Builds the .xlsx in the browser and hands it to the merchant as a download. */
export async function exportExcel(state: SheinState): Promise<string> {
  const now = new Date();
  // The library is large, so it is only fetched when the merchant asks for an Excel file.
  const ExcelJS = (await import("exceljs")).default;
  const workbook = fillWorkbook(new ExcelJS.Workbook(), state, now);
  const buffer = await workbook.xlsx.writeBuffer();
  const name = excelFileName(now);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return name;
}
