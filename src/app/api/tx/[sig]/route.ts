import type { NextRequest } from "next/server";
import { getAccounts, getTokenInfo, getTx, type TokenInfo } from "@/lib/solana/fetch";
import { derivedLabels } from "@/lib/solana/derived";
import { labelFor } from "@/lib/solana/labels";
import { RpcError } from "@/lib/solana/rpc";
import type { AccountKind, KnownLabel, ParsedTx } from "@/lib/solana/types";
import { isTxSignature } from "@/lib/solana/validate";
import { fail, failFrom, guard, ok } from "@/lib/server/respond";

export interface TxResponse {
  tx: ParsedTx;
  accounts: Record<string, { kind: AccountKind; ownerProgram: string | null }>;
  labels: Record<string, KnownLabel>;
  tokens: Record<string, TokenInfo>;
  fetchedAt: number;
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/tx/[sig]">) {
  const limited = guard(request, "tx");
  if (limited) return limited;
  const { sig } = await ctx.params;
  if (!isTxSignature(sig)) return fail("INVALID_INPUT", "This is not a valid transaction signature.");

  try {
    const tx = await getTx(sig, { signal: request.signal });
    const parties = new Set<string>([tx.feePayer, ...tx.signers]);
    const mints = new Set<string>();
    for (const m of tx.movements) {
      if (m.from) parties.add(m.from);
      if (m.to) parties.add(m.to);
      if (m.asset !== "SOL") mints.add(m.asset);
    }
    const soft = async <T,>(p: Promise<T>, fallback: T): Promise<T> => {
      try {
        return await p;
      } catch (err) {
        if (!(err instanceof RpcError)) throw err;
        return fallback;
      }
    };
    const [full, tokens] = await Promise.all([
      soft(getAccounts([...parties].slice(0, 100), { signal: request.signal }), {}),
      soft(getTokenInfo([...mints].slice(0, 100), { signal: request.signal }), {} as Record<string, TokenInfo>),
    ]);
    const accounts: TxResponse["accounts"] = {};
    const programs = new Set(tx.programs);
    for (const [a, s] of Object.entries(full)) {
      accounts[a] = { kind: s.kind, ownerProgram: s.ownerProgram };
      if (s.ownerProgram) programs.add(s.ownerProgram);
    }
    const labels: Record<string, KnownLabel> = {};
    for (const a of [...parties, ...programs, ...mints]) {
      const l = labelFor(a);
      if (l) labels[a] = l;
    }
    // Accounts a known program derives for one of the wallets in this transaction, or for a published wallet.
    const wallets = Object.entries(full).filter(([, s]) => s.kind === "wallet").map(([a]) => a);
    const derived = await derivedLabels([...tx.signers, ...wallets], parties);
    for (const [a, l] of Object.entries(derived)) labels[a] ??= l;
    const body: TxResponse = { tx, accounts, labels, tokens, fetchedAt: Date.now() };
    return ok(body, 3600);
  } catch (err) {
    return failFrom(err);
  }
}
