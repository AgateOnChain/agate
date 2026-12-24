import { describe, expect, it } from "vitest";
import { movedText, shareText } from "@/components/token/view";
import type { TokenNode } from "@/lib/token/network";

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

describe("movedText", () => {
  const node = (over: Partial<TokenNode>): TokenNode => ({
    id: "w", address: "w", kind: "wallet", tier: "active", rank: null, balance: null, received: big(0), sent: big(0), txCount: 1, last: null, passThrough: false,
    bought: big(0), sold: big(0), lastSwap: null, hub: null, ...over,
  });

  it("says what an address's own swaps left it with", () => {
    expect(movedText(node({ bought: big(900), sold: big(100), received: big(900), sent: big(100) }), 0)).toBe("Bought 800");
    expect(movedText(node({ bought: big(100), sold: big(900), received: big(100), sent: big(900) }), 0)).toBe("Sold 800");
  });

  it("names both sides when an address sold exactly what it bought", () => {
    expect(movedText(node({ bought: big(500), sold: big(500), received: big(500), sent: big(500) }), 0)).toBe("Bought and sold 500");
  });

  it("keeps plain transfers apart from trades", () => {
    expect(movedText(node({ received: big(700), sent: big(700), passThrough: true }), 0)).toBe("Passed on 700");
    expect(movedText(node({ received: big(700) }), 0)).toBe("Received 700");
    expect(movedText(node({ received: big(1), sent: big(300) }), 0)).toBe("Sent 300");
  });
});
