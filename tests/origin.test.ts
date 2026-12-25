import { describe, expect, it, vi } from "vitest";
import type { SignatureRow } from "@/lib/solana/fetch";
import { HISTORY_PAGE, readOrigin, type OriginSource } from "@/lib/solana/origin";
import { SOL_ASSET, type ParsedTx } from "@/lib/solana/types";

const SYSTEM = "11111111111111111111111111111111";
const NOW = 1_800_000_000;

/** Newest first, as a node lists them, `every` seconds apart. */
const rows = (n: number, every: number, name = "t"): SignatureRow[] => Array.from({ length: n }, (_, i) => ({ signature: `${name}${n - i}`, slot: 1000 - i, blockTime: NOW - i * every, failed: false }));
const tx = (sig: string, extra: Partial<ParsedTx> = {}): ParsedTx => ({
  sig, slot: 1, blockTime: 1, status: "success", fee: "5000", feePayer: "x", signers: [], programs: [SYSTEM], category: "transfer",
  movements: [], solChanges: {}, tokenChanges: {}, mintDecimals: {}, tokenAccounts: {}, ...extra,
});
const pays = (sig: string, from: string, to: string) =>
  tx(sig, { movements: [{ sig, ix: "0", kind: "transfer", basis: "instruction", asset: SOL_ASSET, decimals: 9, amount: "1000", from, to, program: SYSTEM }] });

function source(history: Record<string, SignatureRow[]>, txs: ParsedTx[]) {
  return {
    signatures: vi.fn(async (address: string) => history[address] ?? []),
    tx: vi.fn(async (sig: string) => txs.find((t) => t.sig === sig) ?? tx(sig)),
  } satisfies OriginSource;
}

describe("how a wallet began", () => {
  it("finds the first use and who sent the first SOL", async () => {
    const s = source({ W: rows(3, 60), F: rows(2, 60) }, [pays("t1", "F", "W")]);
    expect(await readOrigin("W", s)).toEqual({ status: "read", firstSeen: NOW - 120, bot: false, funder: { address: "F", busy: false } });
  });

  it("knows a funder with a long history of its own", async () => {
    const s = source({ W: rows(1, 60), EXCHANGE: rows(HISTORY_PAGE, 60) }, [pays("t1", "EXCHANGE", "W")]);
    expect((await readOrigin("W", s)).funder).toEqual({ address: "EXCHANGE", busy: true });
  });

  it("skips failed transactions, and stops after a few that brought no SOL", async () => {
    const list = rows(6, 60);
    list[5].failed = true;
    const s = source({ W: list }, []);
    expect(await readOrigin("W", s)).toMatchObject({ status: "read", funder: null });
    expect(s.tx.mock.calls.map(([sig]) => sig)).toEqual(["t2", "t3", "t4"]);
  });

  it("calls a wallet a bot when a thousand transactions fit into a day and the latest is a trade it signed", async () => {
    const swap = (signers: string[]) => tx("t1000", { category: "swap", signers });
    const fast = { W: rows(HISTORY_PAGE, 60) };
    expect(await readOrigin("W", source(fast, [swap(["W"])]))).toEqual({ status: "long", firstSeen: null, bot: true, funder: null });
    // As busy, but not trading: an exchange paying out.
    expect((await readOrigin("W", source(fast, [tx("t1000", { signers: ["W"] })]))).bot).toBe(false);
    // Named in the trades of others.
    expect((await readOrigin("W", source(fast, [swap(["OTHER"])]))).bot).toBe(false);
    // Trading, at the pace of a person.
    const slow = source({ W: rows(HISTORY_PAGE, 600) }, [swap(["W"])]);
    expect((await readOrigin("W", slow)).bot).toBe(false);
    expect(slow.tx).not.toHaveBeenCalled();
  });

  it("says so when there is no history", async () => {
    expect(await readOrigin("W", source({}, []))).toEqual({ status: "none", firstSeen: null, bot: false, funder: null });
  });
});
