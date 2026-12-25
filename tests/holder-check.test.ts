import { describe, expect, it } from "vitest";
import type { Origin } from "@/lib/solana/origin";
import { checkHolders, CHECK_WALLETS, FRESH_DAYS, type Holding, type SignId } from "@/lib/token/check";

const NOW = 1_800_000_000;
const DAY = 86_400;

const old = (extra: Partial<Origin> = {}): Origin => ({ status: "read", firstSeen: NOW - 400 * DAY, bot: false, funder: null, ...extra });
const paidBy = (address: string, busy = false) => old({ funder: { address, busy } });
const hold = (...amounts: number[]): Holding[] => amounts.map((a, i) => ({ address: `W${i + 1}`, amount: BigInt(a) }));
const everyone = (holders: Holding[], extra: Record<string, Origin> = {}) => ({ ...Object.fromEntries(holders.map((h) => [h.address, old()])), ...extra });
const block = (signers: string[], buyers: string[]) => ({ signers, buyers: buyers.map((address) => ({ address, bought: "1", accounts: [], signedCreation: signers.includes(address) })) });
const showing = (check: ReturnType<typeof checkHolders>, id: SignId) => check.wallets.filter((w) => w.signs.includes(id)).map((w) => w.address);

describe("the holder check", () => {
  const five = hold(400, 300, 200, 60, 40);

  it("is 100 only when no wallet shows a sign", () => {
    const check = checkHolders(five, everyone(five), block([], []), NOW);
    expect(check).toMatchObject({ clean: 100, held: BigInt(1000), marked: BigInt(0), unread: 0, creation: true });
    expect(check.signs.every((s) => s.wallets === 0)).toBe(true);
  });

  it("takes away what marked wallets hold, once for each wallet, and cuts instead of rounding", () => {
    // W1 shows two signs and still counts once. 1 of 1000 marked is 99.9, which is not 100.
    const both = checkHolders(five, everyone(five, { W1: old({ firstSeen: NOW - DAY }) }), block([], ["W1"]), NOW);
    expect(both.clean).toBe(60);
    expect(both.wallets[0].signs).toEqual(["bundle", "fresh"]);
    const tiny = hold(400, 300, 200, 99, 1);
    expect(checkHolders(tiny, everyone(tiny, { W5: old({ bot: true }) }), null, NOW).clean).toBe(99);
  });

  it("marks the creator and wallets the creator paid for, and calls the creator no bundle", () => {
    const check = checkHolders(five, everyone(five, { W2: paidBy("DEV"), W3: paidBy("STRANGER") }), block(["DEV", "W1"], ["W1", "W4"]), NOW);
    expect(showing(check, "creator")).toEqual(["W1", "W2"]);
    expect(showing(check, "bundle")).toEqual(["W4"]);
  });

  it("links wallets with the same first funder, but not through an address that pays for everybody", () => {
    const check = checkHolders(five, everyone(five, { W1: paidBy("A"), W2: paidBy("A"), W3: paidBy("EXCHANGE", true), W4: paidBy("EXCHANGE", true) }), null, NOW);
    expect(showing(check, "linked")).toEqual(["W1", "W2"]);
    // One holder that paid for another is linked with it.
    expect(showing(checkHolders(five, everyone(five, { W5: paidBy("W3") }), null, NOW), "linked")).toEqual(["W3", "W5"]);
    // A single wallet with a funder nobody shares is not.
    expect(showing(checkHolders(five, everyone(five, { W5: paidBy("A") }), null, NOW), "linked")).toEqual([]);
  });

  it("calls a wallet new until the last second of the period, and one with an unseen start not at all", () => {
    const first = (seconds: number | null, status: Origin["status"] = "read") => showing(checkHolders(five, everyone(five, { W1: old({ status, firstSeen: seconds }) }), null, NOW), "fresh");
    expect(first(NOW - FRESH_DAYS * DAY + 1)).toEqual(["W1"]);
    expect(first(NOW - FRESH_DAYS * DAY)).toEqual([]);
    expect(first(null, "long")).toEqual([]);
    expect(first(null, "none")).toEqual(["W1"]);
  });

  it("never counts an unread wallet as clean", () => {
    const rest = Object.fromEntries(Object.entries(everyone(five)).filter(([a]) => a !== "W1"));
    const check = checkHolders(five.concat(hold(0, 0, 0, 0, 0, 10).slice(5)), { ...rest, W6: old() }, null, NOW);
    expect(check).toMatchObject({ unread: 1, held: BigInt(610), creation: false });
    expect(check.wallets.map((w) => w.address)).not.toContain("W1");
  });

  it("gives no figure for a handful of wallets", () => {
    const four = hold(4, 3, 2, 1);
    expect(checkHolders(four, everyone(four), null, NOW).clean).toBeNull();
    expect(checkHolders([], {}, null, NOW).clean).toBeNull();
    const empty = hold(0, 0, 0, 0, 0);
    expect(checkHolders(empty, everyone(empty), null, NOW).clean).toBeNull();
  });

  it("looks at the largest wallets only", () => {
    const many = hold(...Array.from({ length: CHECK_WALLETS + 5 }, () => 10));
    expect(checkHolders(many, everyone(many), null, NOW).wallets).toHaveLength(CHECK_WALLETS);
  });
});
