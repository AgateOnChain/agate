"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { TxResponse } from "@/app/api/tx/[sig]/route";
import { ApiFailure, getJson } from "@/lib/client/api";
import { kindLabel } from "@/lib/graph/model";
import { treasuryHref, treasuryProjects, type Project } from "@/lib/registry/projects";
import { formatUnits, percentOf, shortAddress, utcStamp } from "@/lib/solana/format";
import { SOL_ASSET, SOL_DECIMALS, WSOL_MINT, type ApiError, type Movement, type TxCategory } from "@/lib/solana/types";
import { Address } from "../Address";
import { IconExternal } from "../icons";
import { assetSymbol, nameOf, orbTx, solscanTx } from "../roots/naming";
import type { Meta } from "../roots/useRoots";
import { deriveTreasury, type BurnRow, type ClaimRow } from "@/lib/treasury/derive";
import styles from "./TxView.module.css";

const ZERO = BigInt(0);

/** What this transaction is in the treasury of a listed project, when it is a claim or a burn by one of its published wallets. */
type TreasuryContext = { project: Project; claim: ClaimRow; burn?: undefined } | { project: Project; burn: BurnRow; claim?: undefined };

const CATEGORY: Record<TxCategory, string> = {
  transfer: "Transfer",
  swap: "Swap",
  dex: "Exchange program",
  burn: "Burn",
  mint: "Mint",
  lock: "Lock program",
  stake: "Staking",
  account: "Account setup",
  program: "Program call",
};

const KIND: Record<Movement["kind"], string> = {
  transfer: "Transfer instruction",
  burn: "Burn instruction",
  mint: "Mint instruction",
  "account-funding": "Lamports that fund a new account",
  "account-close": "Lamports returned when an account was closed",
  "program-settled": "Moved by a program, read from the balances before and after",
};

type State = { status: "loading" } | { status: "ready"; data: TxResponse } | { status: "error"; error: ApiError["error"] };

const LOADING: State = { status: "loading" };

/**
 * A claim or a burn by a wallet that a listed project has published is read the same way as on its treasury page.
 * Null for any other transaction.
 */
function treasuryContextOf(tx: TxResponse["tx"] | null, kinds: Meta["kinds"]): TreasuryContext | null {
  if (!tx || tx.status !== "success") return null;
  const one = { ...tx, net: {} };
  for (const project of treasuryProjects()) {
    const t = project.treasury!;
    const wallets = [...new Set([t.income, ...(t.statedBurn ? [t.statedBurn.wallet] : [])])];
    const view = deriveTreasury(
      { mint: project.mint, income: t.income, recipients: (project.wallets ?? []).map((w) => w.address) },
      Object.fromEntries(wallets.map((w) => [w, { txs: [one], exhausted: true }])),
      kinds,
    );
    if (view.claims.length > 0) return { project, claim: view.claims[0] };
    if (view.burns.length > 0) return { project, burn: view.burns[0] };
  }
  return null;
}

function Party({ address, meta, role }: { address: string | null; meta: Meta; role: "from" | "to" }) {
  if (!address) {
    return (
      <span className={styles.party}>
        <span className={styles.unknown}>Not established by the record</span>
        <span className="t-label">{role === "from" ? "The sender" : "The receiver"} cannot be read from this transaction</span>
      </span>
    );
  }
  const naming = nameOf(address, meta);
  const kind = meta.kinds[address];
  const derivedFor = meta.labels[address]?.derived?.wallet;
  return (
    <span className={styles.party}>
      <Link href={`/roots/${address}`} className={`link ${naming.named ? "" : "mono"}`} title={naming.source ? `${address}\n${naming.source}` : address}>
        {naming.title}
      </Link>
      <span className="t-label">
        {naming.named ? shortAddress(address) : kind ? kindLabel(kind) : "Address"}
        {derivedFor ? `, derived for ${nameOf(derivedFor, meta).title}` : ""}
      </span>
    </span>
  );
}

const TONES = ["ink", "mid"] as const;

function InTreasury({ context, symbol, sourceName }: { context: TreasuryContext; symbol: string; sourceName?: string }) {
  const { project } = context;
  const treasury = project.treasury!;
  const roles = new Map((project.wallets ?? []).map((w) => [w.address, w.role]));
  const role = (address: string) => (roles.get(address) ?? shortAddress(address)).toLowerCase();
  const sol = (lamports: bigint) => formatUnits(lamports, SOL_DECIMALS, { maxFraction: 6, minFraction: 6 });
  const units = (amount: bigint) => formatUnits(amount, project.decimals, { minFraction: project.decimals });
  const link = (
    <Link href={treasuryHref(project)} className="btn btn-line btn-small">
      Open the {project.name} treasury reading
    </Link>
  );
  const stated = <p className="t-label">The roles of these wallets are stated by {project.name}. Agate has not verified them.</p>;

  if (context.claim) {
    const c = context.claim;
    const parts: { key: string; label: string; wallet?: string; amount: bigint; tone: string }[] = [];
    let n = 0;
    for (const part of treasury.statedSplit) {
      if (part.wallet) parts.push({ key: part.wallet, label: part.label, wallet: part.wallet, amount: c.sent[part.wallet] ?? ZERO, tone: TONES[n++] ?? "mid" });
    }
    if (c.sentElsewhere > ZERO) parts.push({ key: "elsewhere", label: "Sent to other addresses", amount: c.sentElsewhere, tone: "dotted" });
    if (c.stayed >= ZERO) parts.push({ key: "stayed", label: treasury.statedSplit.find((p) => !p.wallet)?.label ?? "Stayed in the wallet", amount: c.stayed, tone: "pale" });
    return (
      <section className={`page ${styles.context}`} aria-label={`This transaction in the ${project.name} treasury`}>
        <div className={styles.contextText}>
          <p className={styles.contextLead}>
            A claim by the {project.name} {role(treasury.income)}: <span className="num">{sol(c.claimed)}</span> SOL arrived from {sourceName ? `its ${sourceName}` : "an account that a program controls"}
            {c.sent && Object.keys(c.sent).length + (c.sentElsewhere > ZERO ? 1 : 0) > 0 ? ", and part of it was sent on in the same transaction." : ". Nothing was sent on in the same transaction."}
          </p>
          <p className="t-label">One claim can differ from the split the project states. The treasury page compares the whole period.</p>
          {stated}
          {link}
        </div>
        <div>
          <div className={styles.bar} aria-hidden="true">
            {parts
              .filter((p) => p.amount > ZERO)
              .map((p, i) => (
                <span key={p.key} className={styles[p.tone]} style={{ flexGrow: Number(p.amount), "--i": i } as React.CSSProperties} />
              ))}
          </div>
          <dl className={styles.parts}>
            {parts.map((p) => (
              <div key={p.key}>
                <dt>
                  <span className={`${styles.swatch} ${styles[p.tone]}`} aria-hidden="true" />
                  {p.wallet ? (
                    <Link href={`/roots/${p.wallet}`} className="link">
                      {p.label}
                    </Link>
                  ) : (
                    p.label
                  )}
                </dt>
                <dd className="num">
                  {sol(p.amount)} SOL <small>{percentOf(p.amount, c.claimed, 2)}%</small>
                </dd>
              </div>
            ))}
            {c.stayed < ZERO && (
              <div>
                <dt>Sent on beyond what was claimed, from the wallet&apos;s balance</dt>
                <dd className="num">{sol(-c.stayed)} SOL</dd>
              </div>
            )}
          </dl>
        </div>
      </section>
    );
  }

  const b = context.burn;
  return (
    <section className={`page ${styles.context}`} aria-label={`This transaction in the ${project.name} treasury`}>
      <div className={styles.contextText}>
        <p className={styles.contextLead}>
          {b.bought > ZERO ? "A buyback and burn" : "A burn"} by the {project.name} {role(b.by)}.{" "}
          {b.bought > ZERO &&
            (b.burned > b.bought
              ? "More was burned than was bought here. The rest came from what the wallet already held."
              : b.burned < b.bought
                ? "Less was burned than was bought here. The rest stayed in the wallet."
                : "Everything that was bought here was burned.")}
        </p>
        {stated}
        {link}
      </div>
      <dl className={styles.parts}>
        <div>
          <dt>Bought in this transaction</dt>
          <dd className="num">
            {units(b.bought)} {symbol}
          </dd>
        </div>
        <div>
          <dt>SOL the wallet sent in this transaction</dt>
          <dd className="num">{sol(b.spent)} SOL</dd>
        </div>
        <div>
          <dt>Burned</dt>
          <dd className={`num ${styles.burnWord}`}>
            {units(b.burned)} {symbol}
          </dd>
        </div>
        {b.paid !== null && b.paid !== b.spent && (
          <div>
            <dt>
              Paid for the burned amount <span className="t-label">derived: the SOL sent, in proportion to how much of what was bought was burned</span>
            </dt>
            <dd className="num">{sol(b.paid)} SOL</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export function TxView({ sig }: { sig: string }) {
  // An answer is kept with the request it belongs to. Until the answer for the current request is in, the page is loading.
  const [answer, setAnswer] = useState<{ request: string; state: State } | null>(null);
  const [allChanges, setAllChanges] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = `${sig} ${attempt}`;
  const state = answer?.request === request ? answer.state : LOADING;

  useEffect(() => {
    const controller = new AbortController();
    getJson<TxResponse>(`/api/tx/${sig}`, controller.signal)
      .then((data) => setAnswer({ request, state: { status: "ready", data } }))
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        setAnswer({
          request,
          state: {
            status: "error",
            error: err instanceof ApiFailure ? { code: err.code, message: err.message } : { code: "PROVIDER_ERROR", message: "The transaction could not be read." },
          },
        });
      });
    return () => controller.abort();
  }, [sig, request]);

  const data = state.status === "ready" ? state.data : null;
  const meta: Meta = useMemo(() => {
    const kinds: Meta["kinds"] = {};
    const ownerPrograms: Meta["ownerPrograms"] = {};
    for (const [a, v] of Object.entries(data?.accounts ?? {})) {
      kinds[a] = v.kind;
      ownerPrograms[a] = v.ownerProgram;
    }
    return { kinds, ownerPrograms, labels: data?.labels ?? {}, tokens: data?.tokens ?? {} };
  }, [data]);

  const tx = data?.tx ?? null;

  // What every address held after the transaction compared with before.
  const changes = useMemo(() => {
    if (!tx) return [];
    const rows: { address: string; asset: string; decimals: number; change: string }[] = [];
    for (const [address, v] of Object.entries(tx.solChanges)) {
      // The lamports of a token account mirror what its owner's token balance already says: listing both would count it twice.
      if (tx.tokenAccounts[address]) continue;
      rows.push({ address, asset: SOL_ASSET, decimals: SOL_DECIMALS, change: v });
    }
    for (const [key, v] of Object.entries(tx.tokenChanges)) {
      const cut = key.lastIndexOf(":");
      const mint = key.slice(cut + 1);
      rows.push({ address: key.slice(0, cut), asset: mint, decimals: tx.mintDecimals[mint] ?? meta.tokens[mint]?.decimals ?? 0, change: v });
    }
    const named = (a: string) => nameOf(a, meta).named;
    const rank = (a: string) => (a === tx.feePayer ? 0 : tx.signers.includes(a) ? 1 : named(a) ? 2 : 3);
    return rows.sort((a, b) => rank(a.address) - rank(b.address) || a.address.localeCompare(b.address) || a.asset.localeCompare(b.asset));
  }, [tx, meta]);

  const burned = useMemo(() => {
    if (!tx) return null;
    const byAsset = new Map<string, { amount: bigint; decimals: number }>();
    for (const m of tx.movements) {
      if (m.kind !== "burn") continue;
      const t = byAsset.get(m.asset) ?? { amount: BigInt(0), decimals: m.decimals };
      t.amount += BigInt(m.amount);
      byAsset.set(m.asset, t);
    }
    if (byAsset.size !== 1) return null;
    const [[asset, t]] = [...byAsset.entries()];
    return { asset, ...t };
  }, [tx]);

  const kinds = meta.kinds;
  const context = useMemo(() => treasuryContextOf(tx, kinds), [tx, kinds]);

  const symbolOf = (asset: string) => (asset === WSOL_MINT ? "SOL" : assetSymbol(asset, meta));
  const shownChanges = allChanges ? changes : changes.slice(0, 8);

  return (
    <div className={styles.tx}>
      <div className={`page ${styles.status}`}>
        <p>
          Solana mainnet, finalized transactions only.
          {data ? <span className="num"> Last read {new Date(data.fetchedAt).toISOString().slice(11, 19)} UTC.</span> : null}
        </p>
      </div>

      <header className={`page ${styles.header}`}>
        <div className={styles.identity}>
          <p className={styles.kindLine}>
            {tx ? (
              <>
                <span className={`chip ${tx.category === "burn" ? "chip-burn" : ""}`}>{context?.claim ? "Claim" : CATEGORY[tx.category]}</span>
                <span className={`chip ${tx.status === "failed" ? "chip-burn" : "chip-in"}`}>{tx.status === "failed" ? "Failed" : "Succeeded"}</span>
              </>
            ) : (
              <span className="chip">{state.status === "loading" ? "Reading transaction" : "Transaction"}</span>
            )}
          </p>
          <h1 className={`t-product ${styles.title}`}>
            {tx && burned && tx.status === "success" ? (
              <>
                Burn of <span className="num">{formatUnits(burned.amount, burned.decimals)}</span> {symbolOf(burned.asset)}
              </>
            ) : context?.claim ? (
              <>
                Claim of <span className="num">{formatUnits(context.claim.claimed, SOL_DECIMALS)}</span> SOL
              </>
            ) : (
              "Transaction"
            )}
          </h1>
          <div className={styles.signature}>
            <Address value={sig} full noun="signature" />
          </div>
          {tx?.status === "failed" && <p className={styles.failed}>The transaction failed{tx.error ? `: ${tx.error}` : ""}. Nothing below was carried out except the network fee.</p>}
        </div>
        <div className={styles.headerSide}>
          <dl className={styles.facts}>
            <div>
              <dt>Time</dt>
              <dd className="num">{tx ? utcStamp(tx.blockTime).replace(" UTC", "") : "…"}</dd>
            </div>
            <div>
              <dt>Network fee</dt>
              <dd className="num">
                {tx ? formatUnits(tx.fee, SOL_DECIMALS) : "…"}
                {tx && <small> SOL</small>}
              </dd>
            </div>
          </dl>
          <div className={styles.headerActions}>
            <a className="btn btn-line btn-small" href={solscanTx(sig)} target="_blank" rel="noreferrer">
              Solscan <IconExternal size={13} />
            </a>
            <a className="btn btn-line btn-small" href={orbTx(sig)} target="_blank" rel="noreferrer">
              Orb <IconExternal size={13} />
            </a>
          </div>
        </div>
      </header>

      {state.status === "loading" && (
        <div className={`page ${styles.state}`} role="status">
          <p>Reading the transaction.</p>
        </div>
      )}

      {state.status === "error" && (
        <div className={`page ${styles.state}`} role="alert">
          <p>{state.error.code === "NOT_FOUND" ? "No finalized transaction with this signature was found on Solana mainnet." : state.error.message}</p>
          <p className="t-label">A transaction that was sent a moment ago can take a few seconds to be finalized.</p>
          <button type="button" className="btn btn-primary btn-small" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {tx && (
        <>
          {context && (
            <InTreasury
              context={context}
              symbol={context.project.symbol}
              sourceName={context.claim?.sources.length === 1 && meta.labels[context.claim.sources[0]]?.derived?.wallet === context.project.treasury!.income ? meta.labels[context.claim.sources[0]].name : undefined}
            />
          )}

          {/* --- what moved --- */}
          <section className={`page ${styles.block}`} aria-labelledby="moved-title">
            <div className={styles.blockHead}>
              <h2 id="moved-title" className={styles.sectionTitle}>
                What moved
              </h2>
              <p className="t-support">Every movement of value in this transaction, in the order it happened. Movements between accounts of the same owner are left out.</p>
            </div>
            {tx.movements.length === 0 ? (
              <p className={styles.emptyRow}>This transaction moved no value between different owners.</p>
            ) : (
              <ol className={styles.moves}>
                <li className={styles.movesHead} aria-hidden="true">
                  <span />
                  <span>From</span>
                  <span>Amount</span>
                  <span>To</span>
                </li>
                {tx.movements.map((m, i) => {
                  const program = meta.labels[m.program]?.name;
                  return (
                    <li key={`${m.ix}:${i}`} className={m.kind === "burn" ? styles.burnRow : undefined} style={{ "--i": i } as React.CSSProperties}>
                      <span className={`t-label num ${styles.order}`}>{i + 1}</span>
                      {m.kind === "mint" ? (
                        <span className={styles.party}>
                          <span>Newly minted</span>
                          <span className="t-label">Added to the supply</span>
                        </span>
                      ) : (
                        <Party address={m.from} meta={meta} role="from" />
                      )}
                      <span className={styles.amount}>
                        <span className="num">
                          {formatUnits(m.amount, m.decimals)} {symbolOf(m.asset)}
                        </span>
                        <i aria-hidden="true" />
                        <span className="t-label">
                          {KIND[m.kind]}
                          {m.asset === WSOL_MINT ? ", as wrapped SOL" : ""}
                          {program ? `, ${program}` : ""}
                          {m.fee && m.fee !== "0" ? `, ${formatUnits(m.fee, m.decimals)} withheld as transfer fee` : ""}
                        </span>
                      </span>
                      {m.kind === "burn" ? (
                        <span className={styles.party}>
                          <span className={styles.burnWord}>Burned</span>
                          <span className="t-label">Removed from the supply</span>
                        </span>
                      ) : (
                        <Party address={m.to} meta={meta} role="to" />
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <div className={`page ${styles.pair}`}>
            {/* --- balances before and after --- */}
            <section aria-labelledby="changes-title">
              <h2 id="changes-title" className={styles.sectionTitle}>
                Balance changes
              </h2>
              <p className="t-support">
                What each address held after the transaction compared with before. Token balances, wrapped SOL included, are counted for the owner of the token account.
              </p>
              {changes.length === 0 ? (
                <p className={styles.emptyRow}>No balance changed.</p>
              ) : (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Address</th>
                      <th scope="col">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownChanges.map((c) => {
                      const naming = nameOf(c.address, meta);
                      const positive = !c.change.startsWith("-");
                      return (
                        <tr key={`${c.address}:${c.asset}`}>
                          <th scope="row">
                            <Link href={`/roots/${c.address}`} className={`link ${naming.named ? "" : "mono"}`} title={c.address}>
                              {naming.title}
                            </Link>
                            {c.address === tx.feePayer && c.asset === SOL_ASSET && <span className="t-label"> network fee included</span>}
                          </th>
                          <td className={`num ${positive ? styles.pos : ""}`}>
                            {formatUnits(c.change, c.decimals, { sign: true })} {c.asset === WSOL_MINT ? "wrapped SOL" : symbolOf(c.asset)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {changes.length > 8 && (
                <button type="button" className="btn btn-quiet btn-small" aria-expanded={allChanges} onClick={() => setAllChanges((v) => !v)}>
                  {allChanges ? "Show fewer" : `Show all ${changes.length} changes`}
                </button>
              )}
            </section>

            {/* --- who signed, which programs ran --- */}
            <section aria-labelledby="details-title">
              <h2 id="details-title" className={styles.sectionTitle}>
                Details
              </h2>
              <dl className={styles.details}>
                <div>
                  <dt>Fee payer</dt>
                  <dd>
                    <Link href={`/roots/${tx.feePayer}`} className="link">
                      {nameOf(tx.feePayer, meta).title}
                    </Link>
                    <Address value={tx.feePayer} />
                  </dd>
                </div>
                {tx.signers.filter((s) => s !== tx.feePayer).length > 0 && (
                  <div>
                    <dt>Other signers</dt>
                    <dd className={styles.stack}>
                      {tx.signers
                        .filter((s) => s !== tx.feePayer)
                        .map((s) => (
                          <span key={s}>
                            <Link href={`/roots/${s}`} className="link">
                              {nameOf(s, meta).title}
                            </Link>
                            <Address value={s} />
                          </span>
                        ))}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Programs called</dt>
                  <dd className={styles.stack}>
                    {tx.programs.map((p) => (
                      <span key={p}>
                        <Link href={`/roots/${p}`} className={`link ${meta.labels[p] ? "" : "mono"}`} title={p}>
                          {meta.labels[p]?.name ?? shortAddress(p, 6, 6)}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>Slot</dt>
                  <dd className="num">{tx.slot.toLocaleString("en-US")}</dd>
                </div>
                {tx.memo && (
                  <div>
                    <dt>Memo</dt>
                    <dd className={styles.memo}>{tx.memo}</dd>
                  </div>
                )}
              </dl>
              <p className="t-label">
                The fee payer signs and pays for the transaction. It is not necessarily the owner of what moved. A transfer shows that value moved between two addresses, not who controls them.
              </p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
