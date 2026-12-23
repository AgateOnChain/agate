import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { signedPercent, usdCompact, usdPrice } from "@/lib/market/format";

describe("usdPrice", () => {
  it("writes large prices without cents and ordinary ones with them", () => {
    expect(usdPrice(1533.2)).toBe("$1,533");
    expect(usdPrice(772.0165)).toBe("$772.02");
    expect(usdPrice(1.227)).toBe("$1.23");
    expect(usdPrice(1)).toBe("$1.00");
  });

  it("keeps four significant digits of a price below one dollar", () => {
    expect(usdPrice(0.1127)).toBe("$0.1127");
    expect(usdPrice(0.001858)).toBe("$0.001858");
    expect(usdPrice(0.00043051234)).toBe("$0.0004305");
    expect(usdPrice(0.5)).toBe("$0.50");
  });

  it("never writes a price in exponent form", () => {
    expect(usdPrice(0.0000000123456)).toBe("$0.00000001235");
    expect(usdPrice(1e-13)).toBe("under $0.000000000001");
  });

  it("writes zero as zero and a missing price as not reported", () => {
    expect(usdPrice(0)).toBe("$0");
    expect(usdPrice(null)).toBe("Not reported");
    expect(usdPrice(Number.NaN)).toBe("Not reported");
  });

  it("gives every positive price a text without an exponent that reads back close to it", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 1e-11, max: 1e7, noNaN: true }), (n) => {
        const text = usdPrice(n);
        expect(text).toMatch(/^\$[0-9,]+(\.[0-9]+)?$/);
        const back = Number(text.slice(1).replace(/,/g, ""));
        expect(Math.abs(back - n) / n).toBeLessThan(0.01);
      }),
    );
  });
});

describe("usdCompact", () => {
  it("shortens amounts to three significant digits", () => {
    expect(usdCompact(2229096.98)).toBe("$2.23M");
    expect(usdCompact(95781)).toBe("$95.8K");
    expect(usdCompact(76454215.39)).toBe("$76.5M");
    expect(usdCompact(1_200_000_000)).toBe("$1.2B");
    expect(usdCompact(640.4)).toBe("$640");
    expect(usdCompact(12.5)).toBe("$12.5");
  });

  it("writes zero as zero and a missing amount as not reported", () => {
    expect(usdCompact(0)).toBe("$0");
    expect(usdCompact(null)).toBe("Not reported");
  });
});

describe("signedPercent", () => {
  it("always shows the direction, with a real minus sign", () => {
    expect(signedPercent(37.387)).toBe("+37.4%");
    expect(signedPercent(-1.949)).toBe("\u22121.9%");
    expect(signedPercent(-14.676)).toBe("\u221214.7%");
  });

  it("drops the decimals of a change above a hundred percent", () => {
    expect(signedPercent(1119.57)).toBe("+1,120%");
    expect(signedPercent(152.4)).toBe("+152%");
  });

  it("writes a change too small to show as no change, without a sign", () => {
    expect(signedPercent(0)).toBe("0%");
    expect(signedPercent(0.04)).toBe("0%");
    expect(signedPercent(-0.04)).toBe("0%");
  });

  it("says when the change was not reported", () => {
    expect(signedPercent(null)).toBe("Not reported");
  });
});
