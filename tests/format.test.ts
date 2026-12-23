import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCompact, formatUnits, parseUnits, percentOf, shortAddress, toBig } from "@/lib/solana/format";

const big = (n: bigint | number | string) => BigInt(n);

describe("formatUnits", () => {
  it("formats known values exactly", () => {
    expect(formatUnits("1000000000", 9)).toBe("1");
    expect(formatUnits("1000079934", 9)).toBe("1.000079934");
    expect(formatUnits("6649960155", 6)).toBe("6,649.960155");
    expect(formatUnits("5471", 9)).toBe("0.000005471");
    expect(formatUnits("0", 6)).toBe("0");
    expect(formatUnits("-1500000", 6)).toBe("-1.5");
    expect(formatUnits("1500000", 6, { sign: true })).toBe("+1.5");
    expect(formatUnits("42", 0)).toBe("42");
  });

  it("truncates instead of rounding up", () => {
    expect(formatUnits("1999999", 6, { maxFraction: 2 })).toBe("1.99");
    expect(formatUnits("999", 6, { maxFraction: 2 })).toBe("0");
    expect(formatUnits("-999", 6, { maxFraction: 2 })).toBe("0");
  });

  it("round-trips through parseUnits for any amount and any decimals", async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: big(0), max: big(10) ** big(30) }), fc.integer({ min: 0, max: 18 }), (amount, decimals) => {
        const text = formatUnits(amount, decimals);
        expect(parseUnits(text, decimals)).toBe(amount);
      }),
    );
  });

  it("never shows more than the real amount when digits are cut", async () => {
    await fc.assert(
      fc.property(
        fc.bigInt({ min: big(0), max: big(10) ** big(24) }),
        fc.integer({ min: 0, max: 12 }),
        fc.integer({ min: 0, max: 12 }),
        (amount, decimals, maxFraction) => {
          const shown = parseUnits(formatUnits(amount, decimals, { maxFraction }), decimals);
          expect(shown).not.toBeNull();
          expect(shown! <= amount).toBe(true);
        },
      ),
    );
  });
});

describe("formatCompact", () => {
  it("keeps small values readable and large values short", () => {
    expect(formatCompact("21927840", 9)).toBe("0.02192");
    expect(formatCompact("5471", 9)).toBe("0.000005471");
    expect(formatCompact("6649960155", 6)).toBe("6.64K");
    expect(formatCompact("997763486750", 6)).toBe("997.76K");
    expect(formatCompact("1000000000000000", 6)).toBe("1B");
    expect(formatCompact("25000000", 6)).toBe("25");
    expect(formatCompact("0", 6)).toBe("0");
  });
});

describe("percentOf", () => {
  it("uses the given denominator and refuses to divide by zero", () => {
    expect(percentOf("10000000", "1000000000")).toBe("1.00");
    expect(percentOf("4000000", "1000000000", 1)).toBe("0.4");
    expect(percentOf("1", "3", 4)).toBe("33.3333");
    expect(percentOf("5", "0")).toBeNull();
  });

  it("stays within 0 and 100 for a part of a whole", async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: big(1), max: big(10) ** big(27) }), fc.double({ min: 0, max: 1, noNaN: true }), (whole, share) => {
        const part = (whole * BigInt(Math.floor(share * 1e6))) / BigInt(1e6);
        const pct = Number(percentOf(part, whole, 4));
        expect(pct).toBeGreaterThanOrEqual(0);
        expect(pct).toBeLessThanOrEqual(100);
      }),
    );
  });

  it("is additive up to truncation: shares of a split never exceed the whole", async () => {
    await fc.assert(
      fc.property(fc.array(fc.bigInt({ min: big(0), max: big(10) ** big(18) }), { minLength: 1, maxLength: 12 }), (parts) => {
        const whole = parts.reduce((a, b) => a + b, big(0));
        if (whole === big(0)) return;
        const sum = parts.reduce((a, p) => a + Number(percentOf(p, whole, 6)), 0);
        expect(sum).toBeLessThanOrEqual(100.0000001);
        expect(sum).toBeGreaterThan(100 - parts.length * 0.000002);
      }),
    );
  });
});

describe("parseUnits", () => {
  it("rejects what is not a plain decimal", () => {
    expect(parseUnits("1.5", 6)).toBe(big(1500000));
    expect(parseUnits("1,000", 6)).toBe(big(1000000000));
    expect(parseUnits("", 6)).toBeNull();
    expect(parseUnits("-1", 6)).toBeNull();
    expect(parseUnits("1e9", 6)).toBeNull();
    expect(parseUnits("0.1234567", 6)).toBeNull();
  });
});

describe("toBig", () => {
  it("refuses floats and unsafe integers", () => {
    expect(() => toBig(1.5)).toThrow();
    expect(() => toBig("1.5")).toThrow();
    expect(() => toBig(2 ** 60)).toThrow();
    expect(toBig("123")).toBe(big(123));
  });
});

describe("shortAddress", () => {
  it("keeps both ends", () => {
    expect(shortAddress("HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT")).toBe("HqUT…WmfT");
  });
});
