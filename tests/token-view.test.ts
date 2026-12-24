import { describe, expect, it } from "vitest";
import { labelOf, movedText, type TokenView } from "@/components/token/view";
import { shareText } from "@/lib/solana/format";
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

describe("labelOf", () => {
  const view = { mint: "m", symbol: "OPAL", decimals: 0, supply: big(1_000_000), net: undefined, meta: { labels: {}, kinds: {}, ownerPrograms: {}, tokens: {} } } as unknown as TokenView;
  const node = (balance: bigint | null, over: Partial<TokenNode> = {}): TokenNode => ({
    id: "8WFdQpyrmLXaEYwoBBJwaExample11111111111BJwa", address: null, kind: "wallet", tier: "active", rank: null, balance, received: big(0), sent: big(0), txCount: 1, last: null, passThrough: false,
    bought: big(0), sold: big(0), lastSwap: null, hub: null, ...over,
  });

  it("leads with what an address holds, so that stays when there is room for one line only", () => {
    expect(labelOf(node(big(42_400)), view)).toMatchObject({ title: "4.24%", sub: "8WFd…BJwa", named: false });
  });

  it("names the amount where the share would only say that it is tiny", () => {
    expect(labelOf(node(big(12)), view).title).toBe("12 OPAL");
  });

  it("says that an address holds none, and leads with its name", () => {
    expect(labelOf(node(big(0)), view)).toEqual({ title: "8WFd…BJwa", sub: "Holds none" });
  });

  it("never states a holding that was not read", () => {
    expect(labelOf(node(null, { bought: big(900), received: big(900) }), view)).toEqual({ title: "8WFd…BJwa", sub: "Bought 900" });
    expect(labelOf(node(null, { txCount: 0 }), view).sub).toBe("");
  });

  it("names the amount while the supply is not known", () => {
    expect(labelOf(node(big(5000)), { ...view, supply: null }).title).toBe("5K OPAL");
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
