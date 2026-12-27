import { describe, expect, it } from "vitest";

import { convertAmount, type Currency } from "@/lib/order-money";

function converter(rates: { fxRate: number; usdRate: number }) {
  return (amount: number, from: Currency, to: Currency) => convertAmount(amount, from, to, rates);
}

describe("currency conversion", () => {
  const convert = converter({ fxRate: 412, usdRate: 3.83 });

  it("counts one dollar as 3.83 Saudi riyals", () => {
    expect(convert(1, "USD", "SAR")).toBeCloseTo(3.83, 6);
    expect(convert(3.83, "SAR", "USD")).toBeCloseTo(1, 6);
  });

  it("counts one Saudi riyal as 412 Yemeni rials", () => {
    expect(convert(1, "SAR", "YER")).toBeCloseTo(412, 6);
    expect(convert(412, "YER", "SAR")).toBeCloseTo(1, 6);
  });

  it("converts dollars to Yemeni rials through the Saudi riyal", () => {
    expect(convert(1, "USD", "YER")).toBeCloseTo(3.83 * 412, 6);
  });

  it("follows the dollar rate the merchant typed", () => {
    expect(converter({ fxRate: 412, usdRate: 3.75 })(2, "USD", "SAR")).toBeCloseTo(7.5, 6);
  });
});
