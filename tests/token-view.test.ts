import { describe, expect, it } from "vitest";
import { shareText } from "@/components/token/view";

const big = (v: number | string) => BigInt(v);

describe("shareText", () => {
  it("writes a share of the supply without trailing zeros", () => {
    expect(shareText(big(1877), big(10000))).toBe("18.77%");
    expect(shareText(big(1850), big(10000))).toBe("18.5%");
    expect(shareText(big(5000), big(10000))).toBe("50%");
    expect(shareText(big(10000), big(10000))).toBe("100%");
  });

  it("says nothing is nothing", () => {
    expect(shareText(big(0), big(10000))).toBe("0%");
  });

  it("does not round something down to nothing", () => {
    expect(shareText(big(1), big(1_000_000))).toBe("under 0.01%");
    expect(shareText(big(99), big(1_000_000))).toBe("under 0.01%");
    expect(shareText(big(100), big(1_000_000))).toBe("0.01%");
  });

  it("gives no share while the supply is not known or is zero", () => {
    expect(shareText(big(5), null)).toBeNull();
    expect(shareText(big(5), big(0))).toBeNull();
  });
});
