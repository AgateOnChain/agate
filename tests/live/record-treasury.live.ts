import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { treasuryProjects } from "@/lib/registry/projects";
import { getAccount, getActivity, type ActivityTx } from "@/lib/solana/fetch";
import { labelFor } from "@/lib/solana/labels";
import type { AccountKind, KnownLabel } from "@/lib/solana/types";
import { deriveTreasury, type WalletHistory } from "@/lib/treasury/derive";

/**
 * Records one reading of a project's published wallets from Solana mainnet.
 *
 * Agate's own token is written to `src/content/recorded/`: the home page shows that
 * reading with its date, so it never waits for a provider and never shows an invented number.
 * Any other project is written to `tests/fixtures/recorded/`, where it keeps the reader under test.
 *
 * It only writes when asked to:
 *
 *   AGATE_RECORD=agate npm run test:live -- record-treasury
 */
const slug = process.env.AGATE_RECORD;
const BUDGET = Number(process.env.AGATE_RECORD_TX ?? 120);

describe.skipIf(!slug)("record a treasury reading", () => {
  it(`reads ${slug} and writes the recording`, { timeout: 900_000 }, async () => {
    const project = treasuryProjects().find((p) => p.slug === slug);
    expect(project, `no project with published wallets is called ${slug}`).toBeDefined();
    const treasury = project!.treasury!;
    const wallets = [...new Set([treasury.income, ...(treasury.statedBurn ? [treasury.statedBurn.wallet] : [])])];

    const txs: Record<string, ActivityTx[]> = {};
    const cursors: Record<string, string | null | undefined> = {};
    const kinds: Record<string, AccountKind> = {};
    const owners: Record<string, string | null> = {};
    const labels: Record<string, KnownLabel> = {};
    const tokens: Record<string, { symbol?: string | null; decimals: number | null }> = {};
    const coverage: Record<string, { tokenAccounts: number; tokenAccountsScanned: number; unavailable: number }> = {};

    const read = async (wallet: string) => {
      const first = cursors[wallet] === undefined;
      const page = await getActivity(wallet, first ? { limit: 12 } : { cursor: cursors[wallet]! });
      txs[wallet] = [...(txs[wallet] ?? []), ...page.txs];
      cursors[wallet] = page.cursor;
      for (const [a, v] of Object.entries(page.accounts)) {
        kinds[a] = v.kind;
        owners[a] = v.ownerProgram;
      }
      Object.assign(labels, page.labels);
      for (const [mint, t] of Object.entries(page.tokens)) tokens[mint] = { symbol: t.symbol, decimals: t.decimals };
      const c = coverage[wallet] ?? { tokenAccounts: 0, tokenAccountsScanned: 0, unavailable: 0 };
      coverage[wallet] = first
        ? { tokenAccounts: page.coverage.tokenAccounts, tokenAccountsScanned: page.coverage.tokenAccountsScanned, unavailable: page.coverage.unavailable }
        : { ...c, unavailable: c.unavailable + page.coverage.unavailable };
      console.log(wallet.slice(0, 4), "loaded", txs[wallet].length, page.cursor ? "more to read" : "nothing older");
    };

    for (const w of wallets) await read(w);
    // Always extend the wallet whose loaded history reaches back the least: it is the one that limits the common period.
    for (;;) {
      const loaded = wallets.reduce((n, w) => n + txs[w].length, 0);
      if (loaded >= BUDGET) break;
      const open = wallets.filter((w) => cursors[w]);
      if (open.length === 0) break;
      const oldest = (w: string) => Math.min(...txs[w].map((t) => t.slot));
      await read(open.sort((a, b) => oldest(b) - oldest(a))[0]);
    }

    const histories: Record<string, WalletHistory> = {};
    for (const w of wallets) histories[w] = { txs: txs[w], exhausted: cursors[w] === null };
    const view = deriveTreasury({ mint: project!.mint, income: treasury.income, recipients: (project!.wallets ?? []).map((w) => w.address) }, histories, kinds);
    expect(view.period.ready).toBe(true);
    expect(view.totals.claims).toBeGreaterThan(0);

    // Every transfer in the counted period that touches one of the wallets read, added up per pair and asset.
    const seen = new Set<string>();
    const edges = new Map<
      string,
      { from: string | null; to: string | null; kind: string; asset: string; decimals: number; amount: bigint; transfers: number; latest: { sig: string; blockTime: number | null; slot: number } }
    >();
    const read_ = new Set(wallets);
    for (const w of wallets) {
      for (const tx of txs[w]) {
        if (seen.has(tx.sig) || tx.status !== "success") continue;
        if (view.period.afterSlot !== null && tx.slot <= view.period.afterSlot) continue;
        seen.add(tx.sig);
        for (const m of tx.movements) {
          if (m.kind !== "transfer" && m.kind !== "burn") continue;
          if (!(m.from && read_.has(m.from)) && !(m.to && read_.has(m.to))) continue;
          const key = `${m.from}>${m.kind === "burn" ? "burned" : m.to}>${m.asset}`;
          const e = edges.get(key) ?? {
            from: m.from,
            to: m.kind === "burn" ? null : m.to,
            kind: m.kind,
            asset: m.asset,
            decimals: m.decimals,
            amount: BigInt(0),
            transfers: 0,
            latest: { sig: tx.sig, blockTime: tx.blockTime, slot: tx.slot },
          };
          e.amount += BigInt(m.amount);
          e.transfers += 1;
          if (tx.slot > e.latest.slot) e.latest = { sig: tx.sig, blockTime: tx.blockTime, slot: tx.slot };
          edges.set(key, e);
        }
      }
    }

    const mint = await getAccount(project!.mint);
    const used = new Set<string>();
    for (const e of edges.values()) {
      if (e.from) used.add(e.from);
      if (e.to) used.add(e.to);
    }
    const str = (v: bigint | null) => (v === null ? null : v.toString());
    const burner = treasury.statedBurn ? view.burners[treasury.statedBurn.wallet] : undefined;

    const recording = {
      note: "One reading of public Solana mainnet data, made by tests/live/record-treasury.live.ts. Amounts are base units as text.",
      project: project!.slug,
      recordedAt: new Date().toISOString(),
      period: { after: view.period.after, until: view.period.until, wholeHistory: view.period.afterSlot === null },
      wallets: Object.fromEntries(wallets.map((w) => [w, { counted: view.wallets[w]?.counted ?? 0, loaded: txs[w].length, ...coverage[w] }])),
      claims: {
        count: view.totals.claims,
        claimed: str(view.totals.claimed),
        sources: view.totals.sources,
        sent: Object.fromEntries(Object.entries(view.totals.sent).map(([a, v]) => [a, v.toString()])),
        sentIn: view.totals.sentIn,
        sentElsewhere: str(view.totals.sentElsewhere),
        stayed: str(view.totals.stayed),
      },
      burns: burner
        ? {
            wallet: treasury.statedBurn!.wallet,
            count: burner.burns,
            burned: str(burner.burned),
            bought: str(burner.bought),
            spent: str(burner.spent),
            paid: str(burner.paid),
            received: str(burner.received),
            matched: burner.matched ? { burns: burner.matched.burns, received: str(burner.matched.received), paid: str(burner.matched.paid) } : null,
            list: view.burns.map((b) => ({ sig: b.sig, blockTime: b.blockTime, burned: str(b.burned), bought: str(b.bought), spent: str(b.spent), paid: str(b.paid) })),
          }
        : null,
      supply: mint.mint ? { amount: mint.mint.supply, decimals: mint.mint.decimals, mintAuthority: mint.mint.mintAuthority } : null,
      edges: [...edges.values()]
        .sort((a, b) => b.transfers - a.transfers)
        .map((e) => ({ ...e, amount: e.amount.toString() })),
      accounts: Object.fromEntries(
        [...used].map((a) => {
          const owner = owners[a] ?? null;
          // The owning program is named only for accounts that hold a program's data, where it says what kind of account this is.
          const ownerName = kinds[a] === "program-account" && owner ? (labelFor(owner)?.name ?? null) : null;
          return [a, { kind: kinds[a] ?? null, ownerProgram: kinds[a] === "program-account" ? owner : null, ownerName, label: labels[a] ?? null }];
        }),
      ),
      tokens,
    };

    const dir = fileURLToPath(new URL(project!.slug === AGATE_TOKEN.slug ? "../../src/content/recorded/" : "../fixtures/recorded/", import.meta.url));
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}${project!.slug}-treasury.json`, JSON.stringify(recording, null, 2) + "\n");
    console.log("claims", recording.claims.count, "claimed", recording.claims.claimed, "burns", recording.burns?.count, "edges", recording.edges.length);
  });
});
