import { DEX_PROGRAMS, LOCK_PROGRAMS, NEUTRAL_PROGRAMS, PROGRAMS } from "./labels";
import { SOL_ASSET, SOL_DECIMALS, WSOL_MINT, type Movement, type ParsedTx, type TxCategory } from "./types";

/**
 * Turns a `getTransaction` result (encoding "jsonParsed") into movements
 * between owners.
 *
 * Rules that keep the numbers honest:
 *
 * 1. Every parsed transfer, burn or mint instruction is counted once, whether
 *    it sits at the top level or inside another program's call. Outer and
 *    inner instructions are different instructions, so nothing is counted twice.
 * 2. Token accounts are resolved to the wallet or program account that owns
 *    them. A movement between two accounts of the same owner (wrapping SOL,
 *    paying rent for an own account, closing it again) is internal and dropped.
 * 3. SOL that moved without a transfer instruction (programs can debit their
 *    own accounts directly) shows up as the difference between what the
 *    instructions explain and the recorded balance change. That remainder is
 *    reported as "program-settled" with basis "balance-change", and only gets
 *    a counterparty when exactly one other party changed by the opposite amount.
 * 4. The fee payer is recorded separately. Paying the fee does not make an
 *    account the owner of any asset in the transaction.
 * 5. A failed transaction moved nothing except the fee. Its instructions are
 *    not turned into movements.
 */

// --- raw RPC shapes (only what is read) -------------------------------------

interface RawAccountKey {
  pubkey: string;
  signer: boolean;
  writable: boolean;
  source?: string;
}

interface RawParsed {
  type?: string;
  info?: Record<string, unknown>;
}

export interface RawInstruction {
  programId: string;
  program?: string;
  parsed?: RawParsed | string;
  accounts?: string[];
  data?: string;
}

interface RawTokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  programId?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface RawTransaction {
  slot: number;
  blockTime: number | null;
  version?: number | "legacy";
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: RawTokenBalance[];
    postTokenBalances?: RawTokenBalance[];
    innerInstructions?: { index: number; instructions: RawInstruction[] }[];
    logMessages?: string[];
  } | null;
  transaction: {
    signatures: string[];
    message: {
      accountKeys: RawAccountKey[];
      instructions: RawInstruction[];
    };
  };
}

interface TokenAccountInfo {
  mint: string;
  owner: string | null;
  decimals: number | null;
}

const ZERO = BigInt(0);

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function amountOf(v: unknown): bigint | null {
  if (typeof v === "string" && /^\d+$/.test(v)) return BigInt(v);
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  return null;
}

function describeError(err: unknown): string {
  if (typeof err === "string") return err;
  try {
    const e = err as { InstructionError?: [number, unknown] };
    if (e && Array.isArray(e.InstructionError)) {
      const [index, detail] = e.InstructionError;
      const d = typeof detail === "string" ? detail : JSON.stringify(detail);
      return `Instruction ${index + 1} failed: ${d.replace(/[{}"]/g, "").replace(/:/g, " ")}`;
    }
    return JSON.stringify(err);
  } catch {
    return "Transaction failed";
  }
}

/** Flattens outer and inner instructions with a stable path id. */
function flatten(tx: RawTransaction): { path: string; ix: RawInstruction }[] {
  const out: { path: string; ix: RawInstruction }[] = [];
  const inner = new Map<number, RawInstruction[]>();
  for (const group of tx.meta?.innerInstructions ?? []) inner.set(group.index, group.instructions);
  tx.transaction.message.instructions.forEach((ix, i) => {
    out.push({ path: String(i), ix });
    (inner.get(i) ?? []).forEach((sub, j) => out.push({ path: `${i}.${j}`, ix: sub }));
  });
  return out;
}

function isTokenProgram(programId: string): boolean {
  return programId === PROGRAMS.token || programId === PROGRAMS.token2022;
}

export function parseTransaction(sig: string, tx: RawTransaction): ParsedTx {
  const keys = tx.transaction.message.accountKeys;
  const meta = tx.meta;
  const feePayer = keys[0]?.pubkey ?? "";
  const signers = keys.filter((k) => k.signer).map((k) => k.pubkey);
  const all = flatten(tx);

  const programs: string[] = [];
  for (const { ix } of all) if (!programs.includes(ix.programId)) programs.push(ix.programId);

  const failed = !meta || meta.err !== null;
  const fee = BigInt(meta?.fee ?? 0);

  // --- token account registry: address -> mint, owner, decimals -------------
  const tokenAccounts = new Map<string, TokenAccountInfo>();
  const mintDecimals: Record<string, number> = {};
  const note = (address: string, patch: Partial<TokenAccountInfo>) => {
    const cur = tokenAccounts.get(address) ?? { mint: "", owner: null, decimals: null };
    tokenAccounts.set(address, {
      mint: patch.mint || cur.mint,
      owner: patch.owner ?? cur.owner,
      decimals: patch.decimals ?? cur.decimals,
    });
  };
  for (const b of [...(meta?.preTokenBalances ?? []), ...(meta?.postTokenBalances ?? [])]) {
    const address = keys[b.accountIndex]?.pubkey;
    if (!address) continue;
    note(address, { mint: b.mint, owner: b.owner ?? null, decimals: b.uiTokenAmount.decimals });
    mintDecimals[b.mint] = b.uiTokenAmount.decimals;
  }
  // Accounts created and closed inside the transaction never appear in the
  // balance lists. Their owner is read from the instruction that set them up.
  for (const { ix } of all) {
    if (typeof ix.parsed !== "object" || !ix.parsed?.info) continue;
    const info = ix.parsed.info;
    const type = ix.parsed.type ?? "";
    if (isTokenProgram(ix.programId) && type.startsWith("initializeAccount")) {
      const account = str(info.account);
      if (account) note(account, { mint: str(info.mint) ?? "", owner: str(info.owner) });
    } else if (ix.programId === PROGRAMS.associatedToken && (type === "create" || type === "createIdempotent")) {
      const account = str(info.account);
      if (account) note(account, { mint: str(info.mint) ?? "", owner: str(info.wallet) });
    } else if (isTokenProgram(ix.programId) && (type === "transferChecked" || type === "transferCheckedWithFee")) {
      const mint = str(info.mint);
      const ta = info.tokenAmount as { decimals?: number } | undefined;
      if (mint && typeof ta?.decimals === "number") {
        mintDecimals[mint] = ta.decimals;
        const s = str(info.source);
        const d = str(info.destination);
        if (s) note(s, { mint, decimals: ta.decimals });
        if (d) note(d, { mint, decimals: ta.decimals });
      }
    }
  }
  /** The party that economically holds what sits in `address`. */
  const ownerOf = (address: string | null): string | null => {
    if (!address) return null;
    const t = tokenAccounts.get(address);
    if (t) return t.owner; // may be null when the chain data does not say
    return address;
  };

  const movements: Movement[] = [];
  // Lamport changes that the parsed instructions account for, per account.
  const expected = new Map<string, bigint>();
  const bump = (address: string, delta: bigint) => expected.set(address, (expected.get(address) ?? ZERO) + delta);

  let memo: string | undefined;
  let sawBurn = false;
  let sawMint = false;
  let sawStake = false;

  if (!failed) {
    for (const { path, ix } of all) {
      if (ix.programId === PROGRAMS.memo || ix.programId === PROGRAMS.memoV1) {
        if (typeof ix.parsed === "string" && !memo) memo = ix.parsed.slice(0, 280);
        continue;
      }
      if (ix.programId === PROGRAMS.stake) sawStake = true;
      if (typeof ix.parsed !== "object" || !ix.parsed?.info) continue;
      const info = ix.parsed.info;
      const type = ix.parsed.type ?? "";

      // ---- native SOL through the System Program ---------------------------
      if (ix.programId === PROGRAMS.system) {
        const source = str(info.source);
        let destination: string | null = null;
        let kind: Movement["kind"] = "transfer";
        if (type === "transfer" || type === "transferWithSeed") {
          destination = str(info.destination);
        } else if (type === "createAccount" || type === "createAccountWithSeed") {
          destination = str(info.newAccount);
          kind = "account-funding";
        } else if (type === "withdrawNonceAccount") {
          destination = str(info.destination);
        } else {
          continue;
        }
        const lamports = amountOf(info.lamports);
        const from = type === "withdrawNonceAccount" ? str(info.nonceAccount) : source;
        if (!from || !destination || lamports === null) continue;
        bump(from, -lamports);
        bump(destination, lamports);
        if (lamports === ZERO) continue;
        const fromOwner = ownerOf(from);
        const toOwner = ownerOf(destination);
        if (fromOwner && toOwner && fromOwner === toOwner) continue; // internal: own account
        movements.push({
          sig,
          ix: path,
          kind,
          basis: "instruction",
          asset: SOL_ASSET,
          decimals: SOL_DECIMALS,
          amount: lamports.toString(),
          from: fromOwner,
          to: toOwner,
          // Lamports that left or entered an account belonging to that party, such as rent for its token account.
          ...(fromOwner !== from ? { fromAccount: from } : {}),
          ...(toOwner !== destination ? { toAccount: destination } : {}),
          program: ix.programId,
        });
        continue;
      }

      // ---- SPL Token and Token-2022 ----------------------------------------
      if (!isTokenProgram(ix.programId)) continue;

      if (type === "transfer" || type === "transferChecked" || type === "transferCheckedWithFee") {
        const source = str(info.source);
        const destination = str(info.destination);
        const ta = info.tokenAmount as { amount?: string; decimals?: number } | undefined;
        const amount = amountOf(ta?.amount ?? info.amount);
        if (!source || !destination || amount === null) continue;
        const known = tokenAccounts.get(source) ?? tokenAccounts.get(destination);
        const mint = str(info.mint) ?? known?.mint ?? "";
        const decimals = ta?.decimals ?? (mint ? mintDecimals[mint] : undefined) ?? known?.decimals ?? null;
        if (mint === WSOL_MINT) {
          // Wrapped SOL carries its lamports with it.
          bump(source, -amount);
          bump(destination, amount);
        }
        if (amount === ZERO || !mint || decimals === null) continue;
        const from = ownerOf(source);
        const to = ownerOf(destination);
        if (from && to && from === to) continue; // between own accounts
        const feeAmount = type === "transferCheckedWithFee" ? amountOf(info.feeAmount) : null;
        movements.push({
          sig,
          ix: path,
          kind: "transfer",
          basis: "instruction",
          asset: mint,
          decimals,
          amount: amount.toString(),
          from,
          to,
          fromAccount: source,
          toAccount: destination,
          program: ix.programId,
          ...(feeAmount && feeAmount > ZERO ? { fee: feeAmount.toString() } : {}),
        });
      } else if (type === "burn" || type === "burnChecked") {
        const account = str(info.account);
        const ta = info.tokenAmount as { amount?: string; decimals?: number } | undefined;
        const amount = amountOf(ta?.amount ?? info.amount);
        if (!account || amount === null || amount === ZERO) continue;
        const known = tokenAccounts.get(account);
        const mint = str(info.mint) ?? known?.mint ?? "";
        const decimals = ta?.decimals ?? (mint ? mintDecimals[mint] : undefined) ?? known?.decimals ?? null;
        if (!mint || decimals === null) continue;
        sawBurn = true;
        movements.push({
          sig,
          ix: path,
          kind: "burn",
          basis: "instruction",
          asset: mint,
          decimals,
          amount: amount.toString(),
          from: ownerOf(account),
          to: null,
          fromAccount: account,
          program: ix.programId,
        });
      } else if (type === "mintTo" || type === "mintToChecked") {
        const account = str(info.account);
        const mint = str(info.mint) ?? "";
        const ta = info.tokenAmount as { amount?: string; decimals?: number } | undefined;
        const amount = amountOf(ta?.amount ?? info.amount);
        if (!account || !mint || amount === null || amount === ZERO) continue;
        const decimals = ta?.decimals ?? mintDecimals[mint] ?? tokenAccounts.get(account)?.decimals ?? null;
        if (decimals === null) continue;
        sawMint = true;
        movements.push({
          sig,
          ix: path,
          kind: "mint",
          basis: "instruction",
          asset: mint,
          decimals,
          amount: amount.toString(),
          from: null,
          to: ownerOf(account),
          toAccount: account,
          program: ix.programId,
        });
      }
    }
  }

  // --- balance changes ------------------------------------------------------
  const solChanges: Record<string, string> = {};
  const residualByOwner = new Map<string, bigint>();
  if (meta) {
    keys.forEach((k, i) => {
      const delta = BigInt(meta.postBalances[i] ?? 0) - BigInt(meta.preBalances[i] ?? 0);
      if (delta !== ZERO) solChanges[k.pubkey] = delta.toString();
      if (failed) return;
      let residual = delta - (expected.get(k.pubkey) ?? ZERO);
      if (i === 0) residual += fee; // the fee is explained
      if (residual === ZERO) return;
      const owner = ownerOf(k.pubkey) ?? k.pubkey;
      residualByOwner.set(owner, (residualByOwner.get(owner) ?? ZERO) + residual);
    });
  }

  if (!failed) {
    const sources: [string, bigint][] = [];
    const sinks: [string, bigint][] = [];
    for (const [owner, r] of residualByOwner) {
      if (r < ZERO) sources.push([owner, -r]);
      else if (r > ZERO) sinks.push([owner, r]);
    }
    // The program that did the settling: first invoked program that is not plumbing.
    const settler = programs.find((p) => !NEUTRAL_PROGRAMS.has(p)) ?? PROGRAMS.system;
    const push = (from: string | null, to: string | null, amount: bigint) => {
      if (amount === ZERO) return;
      movements.push({
        sig,
        ix: "bal",
        kind: "program-settled",
        basis: "balance-change",
        asset: SOL_ASSET,
        decimals: SOL_DECIMALS,
        amount: amount.toString(),
        from,
        to,
        program: settler,
      });
    };
    if (sources.length === 1 && sinks.length >= 1) {
      for (const [to, amount] of sinks) push(sources[0][0], to, amount);
    } else if (sinks.length === 1 && sources.length >= 1) {
      for (const [from, amount] of sources) push(from, sinks[0][0], amount);
    } else {
      // Several parties on both sides: the pairing is not established by the
      // record, so each side is reported without a counterparty.
      for (const [from, amount] of sources) push(from, null, amount);
      for (const [to, amount] of sinks) push(null, to, amount);
    }
  }

  // Net token change per owner and mint, straight from the balance lists.
  const tokenChanges: Record<string, string> = {};
  if (meta) {
    const acc = new Map<string, bigint>();
    const add = (b: RawTokenBalance, sign: bigint) => {
      const address = keys[b.accountIndex]?.pubkey;
      const owner = b.owner ?? tokenAccounts.get(address ?? "")?.owner ?? address;
      if (!owner) return;
      const k = `${owner}:${b.mint}`;
      acc.set(k, (acc.get(k) ?? ZERO) + sign * BigInt(b.uiTokenAmount.amount));
    };
    for (const b of meta.postTokenBalances ?? []) add(b, BigInt(1));
    for (const b of meta.preTokenBalances ?? []) add(b, BigInt(-1));
    for (const [k, v] of acc) if (v !== ZERO) tokenChanges[k] = v.toString();
  }

  // --- category -------------------------------------------------------------
  let category: TxCategory;
  const meaningful = programs.filter((p) => !NEUTRAL_PROGRAMS.has(p));
  if (sawBurn) category = "burn";
  else if (programs.some((p) => LOCK_PROGRAMS.has(p))) category = "lock";
  else if (programs.some((p) => DEX_PROGRAMS.has(p))) category = classifyDex(tokenChanges, solChanges, signers);
  else if (sawMint) category = "mint";
  else if (sawStake || programs.includes(PROGRAMS.vote)) category = "stake";
  else if (meaningful.length === 0) category = movements.some((m) => m.kind === "transfer") ? "transfer" : "account";
  else category = "program";

  return {
    sig,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    status: failed ? "failed" : "success",
    ...(failed ? { error: describeError(meta?.err ?? "Transaction failed") } : {}),
    fee: fee.toString(),
    feePayer,
    signers,
    programs,
    category,
    movements,
    solChanges,
    tokenChanges,
    mintDecimals,
    tokenAccounts: Object.fromEntries(
      [...tokenAccounts].filter(([, t]) => t.mint).map(([address, t]) => [address, { mint: t.mint, owner: t.owner }]),
    ),
    ...(memo ? { memo } : {}),
  };
}

/**
 * A transaction that touched an exchange program is a swap when a signer ended
 * up with less of one asset and more of another. Anything else that touched
 * the program (adding or removing liquidity, claiming fees) is reported as a
 * plain exchange-program interaction, because the record alone does not say more.
 */
function classifyDex(tokenChanges: Record<string, string>, solChanges: Record<string, string>, signers: string[]): TxCategory {
  for (const signer of signers) {
    let gained = 0;
    let lost = 0;
    for (const [k, v] of Object.entries(tokenChanges)) {
      if (!k.startsWith(signer + ":")) continue;
      if (BigInt(v) > ZERO) gained++;
      else lost++;
    }
    const sol = BigInt(solChanges[signer] ?? "0");
    // Ignore dust-sized SOL changes (fees, rent) when deciding direction.
    const threshold = BigInt(3_000_000);
    if (sol > threshold) gained++;
    else if (sol < -threshold) lost++;
    if (gained >= 1 && lost >= 1) return "swap";
  }
  return "dex";
}

// --- wallet-centred helpers ---------------------------------------------------

export type Direction = "in" | "out";

export interface WalletMovement extends Movement {
  direction: Direction;
  /** The other side, null when the record does not establish it. */
  counterparty: string | null;
}

/** Movements of `tx` in which `wallet` is the sender or the receiver. */
export function movementsFor(tx: ParsedTx, wallet: string): WalletMovement[] {
  const out: WalletMovement[] = [];
  for (const m of tx.movements) {
    if (m.from === wallet && m.to !== wallet) out.push({ ...m, direction: "out", counterparty: m.to });
    else if (m.to === wallet && m.from !== wallet) out.push({ ...m, direction: "in", counterparty: m.from });
  }
  return out;
}

/** How `wallet` took part in the transaction. */
export function roleOf(tx: ParsedTx, wallet: string): "sender" | "receiver" | "both" | "fee-payer" | "signer" | "mentioned" {
  let sends = false;
  let receives = false;
  for (const m of tx.movements) {
    if (m.from === wallet) sends = true;
    if (m.to === wallet) receives = true;
  }
  if (sends && receives) return "both";
  if (sends) return "sender";
  if (receives) return "receiver";
  if (tx.feePayer === wallet) return "fee-payer";
  if (tx.signers.includes(wallet)) return "signer";
  return "mentioned";
}
