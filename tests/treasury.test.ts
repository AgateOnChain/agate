import * as fc from "fast-check";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ActivityTx } from "@/lib/solana/fetch";
import { allBuiltInLabels } from "@/lib/solana/labels";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import { SOL_ASSET, WSOL_MINT, type AccountKind, type KnownLabel, type Movement, type ParsedTx } from "@/lib/solana/types";
import { deriveTreasury, readPeriod, type TreasuryRoles, type WalletHistory } from "@/lib/treasury/derive";
import { claimSource } from "@/lib/treasury/source";

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));

function fixture(name: string): ActivityTx {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  const tx: ParsedTx = parseTransaction(signature, raw as RawTransaction);
  const { tokenAccounts: _a, solChanges: _b, tokenChanges: _c, mintDecimals: _d, ...rest } = tx;
  void [_a, _b, _c, _d]; // Left out on purpose: an activity entry does not carry them.
  return { ...rest, net: {} };
}

const FEE = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BOT = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const VAULT = "HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const ROLES: TreasuryRoles = { mint: SNOWBALL, income: FEE, recipients: [BOT, TEAM] };
/** A wallet whose whole history is loaded: nothing limits the period. */
const whole = (txs: ActivityTx[]): WalletHistory => ({ txs, exhausted: true });
/** A wallet with older transactions still to load. */
const partial = (txs: ActivityTx[]): WalletHistory => ({ txs, exhausted: false });
const big = (n: number | string) => BigInt(n);

describe("a claim at bond.rip", () => {
  const claim = fixture("bond-fee-claim");
  const COLLECTOR = "DVadcWUfC4M55qea7Zfev2zHCnNrWbXsLBt7Ptbx95h4";
  const CREATOR = "27UUnqpZfjTAhySECoJT9uCnQzAFrCYeSTYi2ALDasS4";
  const view = deriveTreasury({ mint: SNOWBALL, income: CREATOR, recipients: [] }, { [CREATOR]: whole([claim]) }, { [COLLECTOR]: "pda", [CREATOR]: "wallet" });
  const labels = allBuiltInLabels();

  it("counts what the collector paid the creator, and nothing of what it kept", () => {
    expect(view.claims).toHaveLength(1);
    expect(view.claims[0].claimed).toBe(big(4954118963));
    expect(view.claims[0].sources).toEqual([COLLECTOR]);
    expect(view.claims[0].sentElsewhere).toBe(big(0));
  });

  it("names the collector as the source, without saying it was derived for the creator", () => {
    expect(claimSource(view.totals.sources, labels, CREATOR)).toEqual({ name: "bond.rip collector", program: null });
  });

  it("names a creator vault only for the wallet it was derived for, and nothing for two sources or an unknown one", () => {
    const vault: KnownLabel = { name: "pump.fun creator vault", kind: "vault", source: "", derived: { wallet: FEE, program: "p", programName: "pump.fun", seed: "creator-vault" } };
    expect(claimSource([VAULT], { [VAULT]: vault }, FEE)).toEqual({ name: "pump.fun creator vault", program: "pump.fun" });
    expect(claimSource([VAULT], { [VAULT]: vault }, TEAM)).toBeNull();
    expect(claimSource([VAULT, COLLECTOR], { ...labels, [VAULT]: vault }, FEE)).toBeNull();
    expect(claimSource([TEAM], labels, FEE)).toBeNull();
    expect(claimSource([], labels, FEE)).toBeNull();
  });
});

describe("deriveTreasury with real transactions", () => {
  const claim = fixture("fee-claim-split");
  const first = fixture("first-claim");
  const burn = fixture("buyback-burn");
  const sol = fixture("sol-transfer");
  const usdc = fixture("usdc-payment");
  const failed = fixture("failed-swap");
  // The account the first claim was paid from, as recorded in that transaction.
  const firstSource = first.movements.find((m) => m.to === FEE)!.from!;
  const kinds: Record<string, AccountKind> = { [VAULT]: "pda", [firstSource]: "pda", [FEE]: "wallet", [BOT]: "wallet", [TEAM]: "wallet" };

  it("reads a claim and what was sent on in the same transaction", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([claim]) }, kinds);
    expect(view.claims).toHaveLength(1);
    const row = view.claims[0];
    expect(row.sig).toBe(claim.sig);
    expect(row.claimed).toBe(big(87077471));
    expect(row.wrapped).toBe(big(0));
    expect(row.sources).toEqual([VAULT]);
    expect(row.sent).toEqual({ [BOT]: big(34826000), [TEAM]: big(28306000) });
    expect(row.sentElsewhere).toBe(big(0));
    expect(row.stayed).toBe(big(87077471 - 34826000 - 28306000));
    expect(view.other).toHaveLength(0);
    expect(view.totals.sources).toEqual([VAULT]);
    expect(view.totals.sentIn).toEqual({ [BOT]: 1, [TEAM]: 1 });
  });

  it("counts a claim paid in wrapped SOL, and says how much of it was wrapped", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([first]) }, kinds);
    expect(view.claims).toHaveLength(1);
    expect(view.claims[0].claimed).toBe(big("79161587308"));
    expect(view.claims[0].wrapped).toBe(big("79161587308"));
    expect(view.claims[0].sent).toEqual({});
    expect(view.claims[0].stayed).toBe(big("79161587308"));
  });

  it("does not call it a claim when the kind of the source is unknown", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([claim]) }, {});
    expect(view.claims).toHaveLength(0);
    expect(view.other.some((r) => r.direction === "in" && r.counterparty === VAULT && r.amount === big(87077471))).toBe(true);
  });

  it("adds the totals in base units and sorts newest first", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([first, claim]) }, kinds);
    expect(view.claims.map((c) => c.sig)).toEqual([claim.sig, first.sig]);
    expect(view.totals.claims).toBe(2);
    expect(view.totals.claimed).toBe(big(87077471) + big("79161587308"));
    expect(view.totals.wrapped).toBe(big("79161587308"));
    expect(view.totals.sent).toEqual({ [BOT]: big(34826000), [TEAM]: big(28306000) });
    expect(view.totals.stayed).toBe(view.totals.claimed - big(34826000) - big(28306000));
    expect(view.period).toMatchObject({ ready: true, afterSlot: null, until: claim.blockTime });
  });

  it("reads a buyback and burn by the published bot wallet", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([]), [BOT]: whole([burn]) }, kinds);
    expect(view.burns).toHaveLength(1);
    const row = view.burns[0];
    expect(row.by).toBe(BOT);
    expect(row.burned).toBe(big("6649960155"));
    expect(row.bought).toBe(big("6619160427"));
    expect(row.spent).toBe(big(21927840 + 5472 + 186015 + 5471));
    // More was burned than bought here, so everything spent in the transaction went into the burn.
    expect(row.paid).toBe(big(22124798));
    expect(view.burners[BOT]).toEqual({
      received: big(0),
      receivedAfterLatestBurn: big(0),
      burns: 1,
      burned: big("6649960155"),
      bought: big("6619160427"),
      spent: big(22124798),
      paid: big(22124798),
      unpriced: 0,
      matched: { burns: 1, received: big(0), paid: big(22124798) },
    });
  });

  it("charges a burn only its share when the wallet bought more than it burned", () => {
    // The real case from 22 Dec 2026, 01:37 UTC: 202,091.523514 bought, 2,493.827547 burned, 0.68277 SOL spent.
    const tx: ActivityTx = {
      ...burn,
      sig: "bought-more",
      movements: [
        { sig: "bought-more", ix: "0", kind: "transfer", basis: "instruction", asset: SNOWBALL, decimals: 6, amount: "202091523514", from: "pool", to: BOT, program: "p" },
        { sig: "bought-more", ix: "1", kind: "transfer", basis: "instruction", asset: WSOL_MINT, decimals: 9, amount: "682770000", from: BOT, to: "pool", program: "p" },
        { sig: "bought-more", ix: "2", kind: "burn", basis: "instruction", asset: SNOWBALL, decimals: 6, amount: "2493827547", from: BOT, to: null, program: "p" },
      ],
    };
    const view = deriveTreasury(ROLES, { [FEE]: whole([]), [BOT]: whole([tx]) }, kinds);
    expect(view.burns[0].spent).toBe(big(682770000));
    expect(view.burns[0].paid).toBe((big(682770000) * big("2493827547")) / big("202091523514"));
    expect(view.burns[0].paid).toBe(big(8425443));
  });

  it("does not put a price on a burn without a purchase in the same transaction", () => {
    const tx: ActivityTx = {
      ...burn,
      sig: "burn-only",
      movements: [{ sig: "burn-only", ix: "0", kind: "burn", basis: "instruction", asset: SNOWBALL, decimals: 6, amount: "1000000", from: BOT, to: null, program: "p" }],
    };
    const view = deriveTreasury(ROLES, { [FEE]: whole([]), [BOT]: whole([tx]) }, kinds);
    expect(view.burns[0].paid).toBeNull();
    expect(view.burners[BOT]).toMatchObject({ burns: 1, paid: big(0), unpriced: 1 });
  });

  it("sets what the bot received since its previous burn next to what the burn spent", () => {
    // The claim (12:08 UTC) is later than the burn (10:39 UTC), so it counts as received after the latest burn.
    expect(claim.slot).toBeGreaterThan(burn.slot);
    const view = deriveTreasury(ROLES, { [FEE]: whole([claim]), [BOT]: whole([burn, claim]) }, kinds);
    expect(view.burners[BOT].received).toBe(big(34826000));
    expect(view.burners[BOT].receivedAfterLatestBurn).toBe(big(34826000));
    // With the whole history loaded, everything before the first burn is known: nothing was received.
    expect(view.burns[0].receivedSincePrevious).toBe(big(0));
  });

  it("does not say what came before the oldest burn while older history is unread", () => {
    const older = { ...sol, slot: burn.slot - 10, sig: "older" };
    const view = deriveTreasury(ROLES, { [FEE]: whole([]), [BOT]: partial([burn, older]) }, kinds);
    expect(view.period).toMatchObject({ ready: true, afterSlot: older.slot, limitedBy: BOT });
    expect(view.burns).toHaveLength(1);
    expect(view.burns[0].receivedSincePrevious).toBeNull();
  });

  it("counts a transaction once when two wallets' histories contain it", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([claim, claim, burn]), [BOT]: whole([burn, claim, burn]) }, kinds);
    expect(view.claims).toHaveLength(1);
    expect(view.burns).toHaveLength(1);
    expect(view.wallets[FEE]).toEqual({ loaded: 2, counted: 2, failed: 0 });
    expect(view.wallets[BOT]).toEqual({ loaded: 2, counted: 2, failed: 0 });
  });

  it("lists other transfers of the fee wallet apart from claims", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([sol, usdc, claim]) }, kinds);
    expect(view.claims).toHaveLength(1);
    expect(view.other.length).toBeGreaterThan(0);
    for (const row of view.other) {
      expect([sol.sig, usdc.sig]).toContain(row.sig);
      expect(row.amount > big(0)).toBe(true);
    }
  });

  it("ignores failed transactions but counts them", () => {
    const view = deriveTreasury(ROLES, { [FEE]: whole([failed, claim]) }, kinds);
    expect(view.claims).toHaveLength(1);
    expect(view.other).toHaveLength(0);
    expect(view.wallets[FEE]).toEqual({ loaded: 2, counted: 1, failed: 1 });
  });

  it("counts only the stretch that every wallet's loaded history covers", () => {
    // The bot's history is loaded back to the burn only, so the fee wallet's older first claim is outside the period.
    expect(first.slot).toBeLessThan(burn.slot);
    const view = deriveTreasury(ROLES, { [FEE]: partial([claim, first]), [BOT]: partial([claim, burn]) }, kinds);
    expect(view.period).toMatchObject({ ready: true, afterSlot: burn.slot, after: burn.blockTime, limitedBy: BOT });
    expect(view.claims.map((c) => c.sig)).toEqual([claim.sig]);
    // The burn sits exactly on the edge: transactions in that slot may be missing, so it is not counted.
    expect(view.burns).toHaveLength(0);
    expect(view.wallets[FEE]).toEqual({ loaded: 2, counted: 1, failed: 0 });
  });

  it("says nothing before every wallet has been read once", () => {
    const view = deriveTreasury(ROLES, { [FEE]: partial([claim]), [BOT]: partial([]) }, kinds);
    expect(view.period.ready).toBe(false);
    expect(view.claims).toHaveLength(0);
    expect(view.wallets[FEE]).toEqual({ loaded: 1, counted: 0, failed: 0 });
  });
});

// --- generated histories -------------------------------------------------------

const OUTSIDER = "9YX7mPqVhTn1PW5iA1B2C3D4E5F6G7H8J9K1L2M3N4P5";
const POOL = "4KfHWqcSJWsrTq19FLzFYm3cGN4oASAj7ZCiUoFx16KS";
const ADDRESSES = [FEE, BOT, TEAM, VAULT, OUTSIDER, POOL];
const GEN_KINDS: Record<string, AccountKind> = { [FEE]: "wallet", [BOT]: "wallet", [TEAM]: "wallet", [VAULT]: "pda", [OUTSIDER]: "wallet", [POOL]: "program-account" };

const movement = fc.record({
  kind: fc.constantFrom<Movement["kind"]>("transfer", "transfer", "transfer", "burn", "account-funding", "program-settled"),
  asset: fc.constantFrom(SOL_ASSET, SOL_ASSET, WSOL_MINT, SNOWBALL),
  amount: fc.bigInt({ min: big(1), max: big(10) ** big(13) }),
  from: fc.constantFrom(...ADDRESSES),
  to: fc.constantFrom(...ADDRESSES, null),
});

const transaction = fc.record({
  slot: fc.integer({ min: 1, max: 1_000_000 }),
  blockTime: fc.option(fc.integer({ min: 1_700_000_000, max: 1_800_000_000 }), { nil: null }),
  status: fc.constantFrom<"success" | "failed">("success", "success", "success", "failed"),
  movements: fc.array(movement, { maxLength: 8 }),
});

function build(list: { slot: number; blockTime: number | null; status: "success" | "failed"; movements: { kind: Movement["kind"]; asset: string; amount: bigint; from: string; to: string | null }[] }[]): ActivityTx[] {
  return list.map((t, i) => {
    const sig = `sig${i.toString().padStart(4, "0")}`;
    return {
      sig,
      slot: t.slot,
      blockTime: t.blockTime,
      status: t.status,
      fee: "5000",
      feePayer: FEE,
      signers: [FEE],
      programs: [],
      category: "transfer",
      net: {},
      movements: t.movements.map((m, k) => ({
        sig,
        ix: String(k),
        kind: m.kind,
        basis: "instruction",
        asset: m.asset,
        decimals: m.asset === SNOWBALL ? 6 : 9,
        amount: m.amount.toString(),
        from: m.from,
        to: m.kind === "burn" ? null : m.to,
        program: "11111111111111111111111111111111",
      })),
    } satisfies ActivityTx;
  });
}

describe("deriveTreasury on generated histories", () => {
  it("accounts for every lamport of a claim: sent, sent elsewhere and stayed add up to it", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { maxLength: 12 }), (list) => {
        const txs = build(list);
        const view = deriveTreasury(ROLES, { [FEE]: whole(txs) }, GEN_KINDS);
        for (const c of view.claims) {
          const sent = Object.values(c.sent).reduce((a, b) => a + b, big(0));
          expect(sent + c.sentElsewhere + c.stayed).toBe(c.claimed);
          expect(c.claimed > big(0)).toBe(true);
          expect(c.wrapped <= c.claimed).toBe(true);
          expect(Object.keys(c.sent).every((w) => w === BOT || w === TEAM)).toBe(true);
        }
        const totalSent = Object.values(view.totals.sent).reduce((a, b) => a + b, big(0));
        expect(totalSent + view.totals.sentElsewhere + view.totals.stayed).toBe(view.totals.claimed);
        expect(view.totals.claims).toBe(view.claims.length);
      }),
    );
  });

  it("puts every transfer of the fee wallet in a claim or in the other list, never in both, and none from failed transactions", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { maxLength: 12 }), (list) => {
        const txs = build(list);
        const view = deriveTreasury(ROLES, { [FEE]: whole(txs) }, GEN_KINDS);
        const claimSigs = new Set(view.claims.map((c) => c.sig));
        const failedSigs = new Set(txs.filter((t) => t.status === "failed").map((t) => t.sig));
        for (const row of view.other) {
          expect(claimSigs.has(row.sig)).toBe(false);
          expect(failedSigs.has(row.sig)).toBe(false);
        }
        for (const sig of claimSigs) expect(failedSigs.has(sig)).toBe(false);
        // Every movement of a successful, non-claim transaction that touches the fee wallet on one side is listed once.
        const expected = txs
          .filter((t) => t.status === "success" && !claimSigs.has(t.sig))
          .flatMap((t) => t.movements.filter((m) => (m.from === FEE) !== (m.to === FEE))).length;
        expect(view.other.length).toBe(expected);
      }),
    );
  });

  it("is not changed by loading the same transactions again or in another wallet's history", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { maxLength: 10 }), (list) => {
        const txs = build(list);
        const once = deriveTreasury(ROLES, { [FEE]: whole(txs), [BOT]: whole(txs) }, GEN_KINDS);
        const twice = deriveTreasury(ROLES, { [FEE]: whole([...txs, ...txs]), [BOT]: whole([...txs].reverse()) }, GEN_KINDS);
        expect(twice.claims).toEqual(once.claims);
        expect(twice.totals).toEqual(once.totals);
        expect(twice.other).toEqual(once.other);
        expect(twice.burns).toEqual(once.burns);
        expect(twice.burners).toEqual(once.burners);
      }),
    );
  });

  it("burn totals equal the burn instructions of the wallets that were read", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { maxLength: 12 }), (list) => {
        const txs = build(list);
        const view = deriveTreasury(ROLES, { [FEE]: whole(txs), [BOT]: whole(txs) }, GEN_KINDS);
        const expected = txs
          .filter((t) => t.status === "success")
          .flatMap((t) => t.movements)
          .filter((m) => m.kind === "burn" && m.asset === SNOWBALL && m.from === BOT)
          .reduce((sum, m) => sum + BigInt(m.amount), big(0));
        expect(view.burners[BOT].burned).toBe(expected);
        expect(view.burns.reduce((sum, b) => sum + b.burned, big(0))).toBe(expected);
        expect(view.burns.every((b) => b.by === BOT)).toBe(true);
        // What a burn is charged never exceeds what the wallet spent in that transaction.
        for (const b of view.burns) if (b.paid !== null) expect(b.paid <= b.spent).toBe(true);
        expect(view.burners[BOT].paid <= view.burners[BOT].spent).toBe(true);
      }),
    );
  });

  it("every lamport the bot received is before a burn or after the latest one, never both", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { maxLength: 14 }), (list) => {
        const txs = build(list);
        const view = deriveTreasury(ROLES, { [FEE]: whole(txs), [BOT]: whole(txs) }, GEN_KINDS);
        const t = view.burners[BOT];
        // The whole history is loaded, so every burn knows what came before it.
        const beforeBurns = view.burns.reduce((sum, b) => sum + (b.receivedSincePrevious ?? big(0)), big(0));
        expect(view.burns.every((b) => b.receivedSincePrevious !== null)).toBe(true);
        // Two burns in one slot both look back to the same earlier burn, so that stretch would be counted twice.
        const slots = view.burns.map((b) => b.slot);
        fc.pre(new Set(slots).size === slots.length);
        expect(beforeBurns + t.receivedAfterLatestBurn).toBe(t.received);
      }),
    );
  });

  it("the period is the newest of the wallets' oldest loaded slots, and nothing at or before it is counted", async () => {
    await fc.assert(
      fc.property(fc.array(transaction, { minLength: 1, maxLength: 10 }), fc.array(transaction, { minLength: 1, maxLength: 10 }), fc.boolean(), (a, b, botDone) => {
        const feeTxs = build(a);
        const botTxs = build(b).map((t) => ({ ...t, sig: "b" + t.sig }));
        const histories = { [FEE]: partial(feeTxs), [BOT]: { txs: botTxs, exhausted: botDone } };
        const period = readPeriod(histories);
        const feeOldest = Math.min(...feeTxs.map((t) => t.slot));
        const botOldest = Math.min(...botTxs.map((t) => t.slot));
        expect(period.afterSlot).toBe(botDone ? feeOldest : Math.max(feeOldest, botOldest));
        const view = deriveTreasury(ROLES, histories, GEN_KINDS);
        const slotOf = new Map([...feeTxs, ...botTxs].map((t) => [t.sig, t.slot]));
        for (const row of [...view.claims, ...view.other, ...view.burns]) expect(slotOf.get(row.sig)!).toBeGreaterThan(period.afterSlot!);
      }),
    );
  });
});
