// Small checks for values that arrive untyped: JSON read from a file, the database or the app script.

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A number from a number or a numeric string; anything else is 0. */
export function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? parseFloat(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
