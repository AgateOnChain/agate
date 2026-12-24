"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AccountResponse } from "@/app/api/account/[address]/route";
import { ApiFailure, getJson } from "@/lib/client/api";
import { kindLabel } from "@/lib/graph/model";
import type { Project } from "@/lib/registry/projects";
import { formatUnits, percentOf, shortAddress, utcStamp } from "@/lib/solana/format";
import { SOL_ASSET, type MintInfo } from "@/lib/solana/types";
import { deriveTreasury, type BurnRow, type ClaimRow, type TreasuryRoles, type TreasuryView, type WalletHistory } from "@/lib/treasury/derive";
import { allotLines, continuingLines } from "@/lib/treasury/flow";
import { Address } from "../Address";
import { IconExternal } from "../icons";
import { assetSymbol, nameOf, solscanTx } from "../roots/naming";
import type { Meta } from "../roots/useRoots";
import { FlowFigure, type FlowPart, type FlowTone } from "./FlowFigure";
import { isExhausted, useHistories } from "./useHistories";
import styles from "./TreasuryDashboard.module.css";

const LINES = 50;
const ZERO = BigInt(0);
const sol = (lamports: bigint, max = 4) => formatUnits(lamports, 9, { maxFraction: max });
/** For table columns: the same number of decimals in every row, so the points line up. */
const solFixed = (lamports: bigint, digits = 6) => formatUnits(lamports, 9, { maxFraction: digits, minFraction: digits });
const pct = (part: bigint, whole: bigint) => percentOf(part, whole, 2);

/** One row of the split: a published wallet, other addresses, or what stayed. */
interface Part {
  key: string;
  label: string;
  wallet?: string;
  stated: number | null;
  amount: bigint;
  /** In how many claims something was sent there. Null for what stayed. */
  claims: number | null;
  tone: FlowTone;
}

function splitParts(project: Project, view: TreasuryView): Part[] {
  const treasury = project.treasury!;
  const burner = treasury.statedBurn?.wallet;
  const wallets = treasury.statedSplit.filter((s) => s.wallet);
  // The wallet that burns comes first: in the picture its lines continue into the burn.
  wallets.sort((a, b) => Number(b.wallet === burner) - Number(a.wallet === burner));
  const tones: FlowTone[] = ["ink", "mid"];
  const parts: Part[] = wallets.map((s, i) => ({
    key: s.wallet!,
    label: s.label,
    wallet: s.wallet,
    stated: s.percent,
    amount: view.totals.sent[s.wallet!] ?? ZERO,
    claims: view.totals.sentIn[s.wallet!] ?? 0,
    tone: tones[Math.min(i, tones.length - 1)],
  }));
  if (view.totals.sentElsewhere > ZERO) {
    parts.push({ key: "elsewhere", label: "Sent to other addresses", stated: null, amount: view.totals.sentElsewhere, claims: null, tone: "dotted" });
  }
  const stays = treasury.statedSplit.find((s) => !s.wallet);
  parts.push({
    key: "stayed",
    label: stays?.label ?? "Stayed in the income wallet",
    stated: stays?.percent ?? null,
    amount: view.totals.stayed,
    claims: null,
    tone: "pale",
  });
  return parts;
}

function TxLink({ sig }: { sig: string }) {
  return (
    <span className={styles.txLink}>
      <Link href={`/tx/${sig}`} className="link exact" title={sig}>
        {shortAddress(sig, 6, 4)}
      </Link>
      <a href={solscanTx(sig)} target="_blank" rel="noreferrer" aria-label="Open this transaction on Solscan" className={styles.iconLink}>
        <IconExternal size={13} />
      </a>
    </span>
  );
}

/** Every claim as one column, banded by where it went. The table under it holds the same numbers. */
function ClaimStrip({ claims, parts, maxColumns = 64 }: { claims: ClaimRow[]; parts: Part[]; maxColumns?: number }) {
  // Oldest on the left, newest on the right.
  const shown = useMemo(() => claims.slice(0, maxColumns).reverse(), [claims, maxColumns]);
  const [picked, setPicked] = useState<string | null>(null);
  const active = shown.find((c) => c.sig === picked) ?? shown[shown.length - 1];
  const tallest = shown.reduce((m, c) => (c.claimed > m ? c.claimed : m), ZERO);
  if (!active) return null;

  const amountOf = (c: ClaimRow, p: Part) => (p.key === "stayed" ? (c.stayed > ZERO ? c.stayed : ZERO) : p.key === "elsewhere" ? c.sentElsewhere : (c.sent[p.key] ?? ZERO));
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "Home" ? -Infinity : e.key === "End" ? Infinity : 0;
    if (!step) return;
    e.preventDefault();
    const i = shown.indexOf(active);
    const next = shown[Math.max(0, Math.min(shown.length - 1, i + step))];
    setPicked(next.sig);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-sig="${next.sig}"]`)?.focus();
  };

  return (
    <div className={styles.strip}>
      <div className={styles.columns} role="group" aria-label="Claims, oldest on the left. Use the arrow keys to move between them." onKeyDown={move}>
        {shown.map((c, i) => (
          <button
            key={c.sig}
            type="button"
            data-sig={c.sig}
            className={c === active ? styles.activeColumn : undefined}
            style={{ "--h": `${Math.max(4, Number((c.claimed * BigInt(1000)) / (tallest || BigInt(1))) / 10)}%`, "--i": i } as React.CSSProperties}
            tabIndex={c === active ? 0 : -1}
            aria-pressed={c === active}
            aria-label={`Claim of ${sol(c.claimed, 6)} SOL, ${utcStamp(c.blockTime)}`}
            onMouseEnter={() => setPicked(c.sig)}
            onFocus={() => setPicked(c.sig)}
            onClick={() => setPicked(c.sig)}
          >
            <span>
              {parts.map((p) => {
                const amount = amountOf(c, p);
                return amount > ZERO ? <i key={p.key} className={styles[p.tone]} style={{ flexGrow: Number((amount * BigInt(10000)) / c.claimed) }} /> : null;
              })}
            </span>
          </button>
        ))}
      </div>
      <p className={styles.stripScale}>
        <span>{utcStamp(shown[0].blockTime)}</span>
        <span>Tallest column: {sol(tallest, 6)} SOL</span>
        <span>{utcStamp(shown[shown.length - 1].blockTime)}</span>
      </p>
      <dl className={styles.readout} aria-live="polite">
        <div>
          <dt>{utcStamp(active.blockTime)}</dt>
          <dd className="num">{solFixed(active.claimed)} SOL claimed</dd>
        </div>
        {parts.map((p) => {
          const amount = amountOf(active, p);
          return (
            <div key={p.key}>
              <dt>
                <i className={`${styles.swatch} ${styles[p.tone]}`} />
                {p.label}
              </dt>
              <dd className="num">
                {solFixed(amount)} SOL <small>{pct(amount, active.claimed)}%</small>
              </dd>
            </div>
          );
        })}
        <div>
          <dt>Transaction</dt>
          <dd>
            <TxLink sig={active.sig} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function useMint(mint: string) {
  const [state, setState] = useState<{ info: MintInfo | null; at: number | null; error: string | null }>({ info: null, at: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    getJson<AccountResponse>(`/api/account/${mint}`, controller.signal)
      .then((res) => setState({ info: res.account.mint ?? null, at: res.fetchedAt, error: res.account.mint ? null : "This address is not a token mint." }))
      .catch((err) => {
        if ((err as Error).name === "AbortError") return;
        setState({ info: null, at: null, error: err instanceof ApiFailure ? err.message : "The supply could not be read." });
      });
    return () => controller.abort();
  }, [mint]);
  return state;
}

export function TreasuryDashboard({ project }: { project: Project }) {
  const treasury = project.treasury!;
  const burner = treasury.statedBurn?.wallet ?? null;
  const wallets = useMemo(() => [treasury.income, ...(burner && burner !== treasury.income ? [burner] : [])], [treasury.income, burner]);
  const { state, loadOlder } = useHistories(wallets);
  const supply = useMint(project.mint);
  const [guide, setGuide] = useState(false);
  const [allClaims, setAllClaims] = useState(false);
  const [allOther, setAllOther] = useState(false);

  const roleOf = useMemo(() => {
    const roles = new Map((project.wallets ?? []).map((w) => [w.address, w.role]));
    return (address: string, meta: Meta) => roles.get(address) ?? nameOf(address, meta).title;
  }, [project.wallets]);

  const view = useMemo(() => {
    const roles: TreasuryRoles = { mint: project.mint, income: treasury.income, recipients: (project.wallets ?? []).map((w) => w.address) };
    const histories: Record<string, WalletHistory> = {};
    for (const address of wallets) {
      const h = state.histories[address];
      histories[address] = { txs: h?.txs ?? [], exhausted: h ? isExhausted(h) : false };
    }
    return deriveTreasury(roles, histories, state.meta.kinds);
  }, [project.mint, project.wallets, treasury.income, wallets, state.histories, state.meta.kinds]);

  const meta = state.meta;
  const histories = wallets.map((a) => state.histories[a]).filter(Boolean);
  const failed = histories.find((h) => h.status === "error");
  const reading = state.reading;
  const exhausted = histories.length > 0 && histories.every(isExhausted);
  const unavailable = histories.reduce((n, h) => n + h.unavailable, 0);
  const ready = view.period.ready;
  const parts = useMemo(() => (ready ? splitParts(project, view) : []), [ready, project, view]);
  const totals = view.totals;
  const burnTotals = burner ? view.burners[burner] : undefined;
  const symbol = project.symbol;
  const units = (amount: bigint, max = project.decimals) => formatUnits(amount, project.decimals, { maxFraction: max });
  const unitsFixed = (amount: bigint) => formatUnits(amount, project.decimals, { minFraction: project.decimals });

  // --- the picture ---
  const figure = useMemo(() => {
    if (!ready || totals.claimed <= ZERO) return null;
    const drawn = parts.map((p) => (p.amount > ZERO ? p.amount : ZERO));
    const counts = allotLines(drawn, LINES);
    const flowParts: FlowPart[] = parts.map((p, i) => ({
      key: p.key,
      label: p.label,
      amount: `${sol(p.amount)} SOL`,
      note: `${pct(p.amount, totals.claimed)}%`,
      href: p.wallet ? `/roots/${p.wallet}` : undefined,
      lines: counts[i],
      tone: p.tone,
    }));
    const source = totals.sources.length === 1 ? totals.sources[0] : null;
    const sourceName = source ? nameOf(source, meta) : null;
    const sourceKind = source ? meta.kinds[source] : undefined;
    return {
      source: {
        label: source ? (sourceName!.named ? sourceName!.title : `${sourceKind ? kindLabel(sourceKind) : "Address"} ${shortAddress(source)}`) : `${totals.sources.length} program-controlled accounts`,
        amount: `${sol(totals.claimed)} SOL`,
        note: `in ${totals.claims} ${totals.claims === 1 ? "claim" : "claims"}`,
        href: source ? `/roots/${source}` : undefined,
      },
      hub: { label: roleOf(treasury.income, meta), amount: `${sol(totals.claimed)} SOL`, note: "claimed", href: `/roots/${treasury.income}` },
      parts: flowParts,
      burn:
        burner && burnTotals && burnTotals.paid > ZERO && parts[0]?.wallet === burner
          ? {
              label: `Burned ${symbol}`,
              amount: `${units(burnTotals.burned, 2)} ${symbol}`,
              note: `for ${sol(burnTotals.paid)} SOL`,
              lines: continuingLines(counts[0], burnTotals.paid, burnTotals.received),
            }
          : null,
    };
    // `units` and `roleOf` only depend on the project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, parts, totals, meta, burner, burnTotals, symbol, treasury.income]);

  // When every claim was paid from one account that a known program derives for the income wallet, say so.
  const vault = useMemo(() => {
    if (!ready || totals.sources.length !== 1) return null;
    const label = meta.labels[totals.sources[0]];
    if (label?.derived?.wallet !== treasury.income) return null;
    return { name: label.name, program: label.derived.programName };
  }, [ready, totals.sources, meta.labels, treasury.income]);

  const periodText = ready
    ? view.period.afterSlot === null
      ? `The whole history of ${wallets.length === 1 ? "this wallet" : "these wallets"}, up to ${utcStamp(view.period.until)}.`
      : `Everything after ${utcStamp(view.period.after)}${view.period.until ? `, up to ${utcStamp(view.period.until)}` : ""}.`
    : null;

  const claimRows = allClaims ? view.claims : view.claims.slice(0, 6);
  const otherOut = view.other.filter((t) => t.direction === "out");
  const otherIn = view.other.filter((t) => t.direction === "in");
  const otherRows = allOther ? [...otherOut, ...otherIn] : [...otherOut, ...otherIn].slice(0, 6);
  const creation = project.creationSupply ? BigInt(project.creationSupply.amount) : null;
  const supplyNow = supply.info ? BigInt(supply.info.supply) : null;

  return (
    <div className={styles.dashboard}>
      {/* --- where the data comes from, and how to read the page --- */}
      <div className={`page ${styles.status}`}>
        <p>
          Solana mainnet, finalized transactions only.
          {state.fetchedAt ? <span className="num"> Last read {new Date(state.fetchedAt).toISOString().slice(11, 19)} UTC.</span> : null}
        </p>
        <button type="button" className="btn btn-quiet btn-small" aria-expanded={guide} aria-controls="treasury-guide" onClick={() => setGuide((v) => !v)}>
          {guide ? "Close the guide" : "How to read this"}
        </button>
      </div>
      <div id="treasury-guide" className={`page ${styles.guide} ${guide ? styles.guideOpen : ""}`} inert={!guide}>
        <div className={styles.guideInner}>
          <dl>
            <div>
              <dt>Claim</dt>
              <dd>
                A transaction in which the {roleOf(treasury.income, meta).toLowerCase()} received SOL from an account that a program controls
                {vault ? `, here the ${vault.name}` : ""}. What it sent on in the same transaction is the split.
              </dd>
            </div>
            <div>
              <dt>Stated and observed</dt>
              <dd>Stated is what the project published. Observed is what the transactions show. Agate sets them side by side and does not decide which is right.</dd>
            </div>
            <div>
              <dt>Lines and bands</dt>
              <dd>The picture draws the claimed SOL as {LINES} lines, each worth {100 / LINES}%. In the strip every column is one claim, banded by where it went.</dd>
            </div>
            <div>
              <dt>Period</dt>
              <dd>Histories are read newest first. Only the stretch that every wallet&apos;s loaded history covers is counted, so nothing inside it is missing.</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* --- identity --- */}
      <header className={`page ${styles.header}`}>
        <div className={styles.identity}>
          <p className={styles.kindLine}>
            <span className="chip chip-in">Wallets published by {project.name}</span>
            <span className="chip">Read-only</span>
          </p>
          <h1 className="t-product">{project.name} treasury</h1>
          <p className={`t-lead ${styles.lead}`}>
            What {project.name} says it does with its fees, next to what its published wallets did.
          </p>
        </div>
        <div className={styles.headerSide}>
          <dl className={styles.facts}>
            <div>
              <dt>Claims</dt>
              <dd className="num">{ready ? totals.claims : "…"}</dd>
            </div>
            <div>
              <dt>Claimed</dt>
              <dd className="num">
                {ready ? sol(totals.claimed) : "…"}
                {ready && <small> SOL</small>}
              </dd>
            </div>
            {burner && (
              <div>
                <dt>Burned</dt>
                <dd className="num">
                  {ready && burnTotals ? units(burnTotals.burned, 0) : "…"}
                  {ready && <small> {symbol}</small>}
                </dd>
              </div>
            )}
          </dl>
          <div className={styles.headerActions}>
            <Link className="btn btn-line btn-small" href={`/roots/${treasury.income}`}>
              Open the {roleOf(treasury.income, meta).toLowerCase()} in Roots
            </Link>
            <a className="btn btn-line btn-small" href={project.site} target="_blank" rel="noreferrer">
              {project.site.replace(/^https?:\/\//, "")} <IconExternal size={13} />
            </a>
          </div>
        </div>
      </header>

      {/* --- what the project says --- */}
      {project.statedPolicy && (
        <section className={`page ${styles.stated}`} aria-labelledby="stated-title">
          <h2 id="stated-title" className="t-label">
            Stated by {project.name}
          </h2>
          <div>
            <p className={styles.policy}>{project.statedPolicy.text}</p>
            <p className="t-label">
              Source: {project.statedPolicy.provenance.source}. Agate has not verified this statement. The sections below show what the transactions say.
            </p>
          </div>
        </section>
      )}

      {/* --- the picture --- */}
      <section className={`page ${styles.block}`} aria-labelledby="flow-title">
        <div className={styles.blockHead}>
          <h2 id="flow-title" className={styles.sectionTitle}>
            Where the claims went
          </h2>
          <p className="t-support num">{periodText ?? "Reading the published wallets."}</p>
        </div>
        <div className={styles.frame}>
          <span className={`${styles.sweep} ${reading ? styles.sweepOn : ""}`} aria-hidden="true" />
          {!ready && !failed && (
            <div className={styles.waiting} role="status">
              <p>Reading {histories.find((h) => h.status === "loading") ? roleOf(histories.find((h) => h.status === "loading")!.address, meta).toLowerCase() : "the wallets"}.</p>
              <p className="t-label">Public Solana endpoints answer slowly. The first numbers take about fifteen seconds.</p>
            </div>
          )}
          {failed && !ready && (
            <div className={styles.waiting} role="alert">
              <p>{failed.error?.message ?? "The wallet history could not be read."}</p>
              <button type="button" className="btn btn-primary btn-small" onClick={loadOlder}>
                Try again
              </button>
            </div>
          )}
          {ready && !figure && (
            <div className={styles.waiting}>
              <p>No claim in this period.</p>
              <p className="t-label">A claim is a transaction in which the wallet received SOL from an account that a program controls.</p>
            </div>
          )}
          {figure && (
            <div className={styles.figureWrap}>
              <FlowFigure lines={LINES} source={figure.source} hub={figure.hub} parts={figure.parts} burn={figure.burn} />
            </div>
          )}
          <p className={styles.caution}>
            Each line is {100 / LINES}% of the SOL claimed in this period.
            {figure?.burn ? ` Red lines: the part of what the ${roleOf(burner!, meta).toLowerCase()} received that it paid for the ${symbol} it burned.` : ""}
            {vault ? ` The ${vault.name} is the account the ${vault.program} program derives for the ${roleOf(treasury.income, meta).toLowerCase()}. Agate repeated the derivation.` : ""} A transfer shows
            that value moved between two addresses. It does not show who controls them.
          </p>
        </div>
      </section>

      {ready && totals.claims > 0 && (
        <div className={`page ${styles.pair}`}>
          {/* --- stated next to observed --- */}
          <section aria-labelledby="split-title">
            <h2 id="split-title" className={styles.sectionTitle}>
              Stated and observed
            </h2>
            <p className="t-support">Shares of the SOL claimed in this period.</p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Part</th>
                  <th scope="col">Stated</th>
                  <th scope="col">Observed</th>
                  <th scope="col">SOL</th>
                  <th scope="col">In claims</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.key}>
                    <th scope="row">
                      <i className={`${styles.swatch} ${styles[p.tone]}`} />
                      {p.wallet ? (
                        <Link href={`/roots/${p.wallet}`} className="link">
                          {p.label}
                        </Link>
                      ) : (
                        p.label
                      )}
                    </th>
                    <td className="num">{p.stated === null ? "not stated" : `${p.stated}%`}</td>
                    <td className="num">{pct(p.amount, totals.claimed)}%</td>
                    <td className="num" title={`${sol(p.amount, 9)} SOL`}>
                      {solFixed(p.amount, 4)}
                    </td>
                    <td className="num">{p.claims === null ? "" : `${p.claims} of ${totals.claims}`}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Claimed</th>
                  <td />
                  <td className="num">100%</td>
                  <td className="num" title={`${sol(totals.claimed, 9)} SOL`}>
                    {solFixed(totals.claimed, 4)}
                  </td>
                  <td className="num">{totals.claims}</td>
                </tr>
              </tfoot>
            </table>
            <p className="t-label">
              &ldquo;In claims&rdquo; counts the claims in which something was sent to that wallet. Network fees are not deducted from what stayed.
              {totals.wrapped > ZERO ? ` ${sol(totals.wrapped)} SOL of the claimed amount arrived as wrapped SOL.` : ""}
            </p>
          </section>

          {/* --- claim by claim --- */}
          <section aria-labelledby="claims-title">
            <h2 id="claims-title" className={styles.sectionTitle}>
              Claim by claim
            </h2>
            <p className="t-support">Every column is one claim. Its height is the amount, its bands are where it went.</p>
            <ClaimStrip claims={view.claims} parts={parts} />
          </section>
        </div>
      )}

      {ready && totals.claims > 0 && (
        <section className={`page ${styles.block}`} aria-labelledby="every-claim-title">
          <div className={styles.blockHead}>
            <h2 id="every-claim-title" className={styles.sectionTitle}>
              Every claim
            </h2>
            <p className="t-support">The same claims as a table, newest first, each with its transaction.</p>
          </div>
          {/* The roles keep this a table for screen readers when a phone lays each row out as a block. */}
          <div className={styles.scroll}>
            <table className={`${styles.table} ${styles.wideTable}`} role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Time
                  </th>
                  <th scope="col" role="columnheader">
                    Claimed (SOL)
                  </th>
                  {parts.map((p) => (
                    <th scope="col" role="columnheader" key={p.key}>
                      {p.label}
                    </th>
                  ))}
                  <th scope="col" role="columnheader">
                    Transaction
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {claimRows.map((c) => (
                  <tr role="row" key={c.sig}>
                    <td role="cell" className="num">
                      {utcStamp(c.blockTime)}
                    </td>
                    <td role="cell" className="num" data-label="Claimed">
                      {solFixed(c.claimed)} <span className={`${styles.unit} ${styles.unitPad}`}>SOL</span>
                    </td>
                    {parts.map((p) => {
                      const amount = p.key === "stayed" ? c.stayed : p.key === "elsewhere" ? c.sentElsewhere : (c.sent[p.key] ?? ZERO);
                      return (
                        <td role="cell" className="num" key={p.key} data-label={p.label}>
                          <span className={amount === ZERO ? styles.none : undefined}>{solFixed(amount)}</span> <small>{pct(amount, c.claimed)}%</small>
                        </td>
                      );
                    })}
                    <td role="cell" data-label="Transaction">
                      <TxLink sig={c.sig} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {view.claims.length > 6 && (
            <button type="button" className="btn btn-quiet btn-small" aria-expanded={allClaims} onClick={() => setAllClaims((v) => !v)}>
              {allClaims ? "Show fewer" : `Show all ${view.claims.length} claims`}
            </button>
          )}
        </section>
      )}

      {/* --- burns --- */}
      {ready && burner && burnTotals && (
        <section className={`page ${styles.block}`} aria-labelledby="burns-title">
          <div className={styles.blockHead}>
            <h2 id="burns-title" className={styles.sectionTitle}>
              Burns
            </h2>
            <p className="t-support">
              Burn instructions on {symbol} by the {roleOf(burner, meta).toLowerCase()} wallet in this period, each with what was bought and spent in the same transaction.
            </p>
          </div>
          {view.burns.length === 0 ? (
            <p className={styles.emptyRow}>No burn of {symbol} by this wallet in the period.</p>
          ) : (
            <div className={styles.scroll}>
              <table className={`${styles.table} ${styles.wideTable}`} role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      Time
                    </th>
                    <th scope="col" role="columnheader">
                      Burned ({symbol})
                    </th>
                    <th scope="col" role="columnheader">
                      Bought in the same transaction
                    </th>
                    <th scope="col" role="columnheader">
                      SOL spent in the transaction
                    </th>
                    <th scope="col" role="columnheader">
                      Paid for the burned amount
                    </th>
                    <th scope="col" role="columnheader">
                      Transaction
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {view.burns.map((b: BurnRow) => (
                    <tr role="row" key={b.sig}>
                      <td role="cell" className="num">
                        {utcStamp(b.blockTime)}
                      </td>
                      <td role="cell" className={`num ${styles.burnCell}`} data-label="Burned">
                        {unitsFixed(b.burned)} <span className={styles.unit}>{symbol}</span>
                      </td>
                      <td role="cell" className="num" data-label="Bought here">
                        {unitsFixed(b.bought)} <span className={styles.unit}>{symbol}</span>
                      </td>
                      <td role="cell" className="num" data-label="SOL spent here">
                        {solFixed(b.spent)} <span className={styles.unit}>SOL</span>
                      </td>
                      <td role="cell" className="num" data-label="Paid for the burned amount">
                        {b.paid === null ? <span className={styles.none}>nothing bought here</span> : `${solFixed(b.paid)} SOL`}
                      </td>
                      <td role="cell" data-label="Transaction">
                        <TxLink sig={b.sig} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {view.burns.length > 0 && (
            <p className={`t-label ${styles.tableNote}`}>
              &ldquo;Paid for the burned amount&rdquo; is derived: the SOL spent in the transaction, in proportion to how much of what was bought there was burned. Where more was burned
              than bought, the rest came from the wallet&apos;s balance and the whole spend is counted.
            </p>
          )}
          <dl className={styles.summary}>
            <div>
              <dt>Received from the {roleOf(treasury.income, meta).toLowerCase()} {view.period.afterSlot === null ? "up to the newest burn" : "between the oldest and the newest burn"}</dt>
              <dd className="num">{burnTotals.matched ? `${sol(burnTotals.matched.received)} SOL` : <span className={styles.none}>needs two burns</span>}</dd>
            </div>
            <div>
              <dt>Paid for the amounts burned in that stretch</dt>
              <dd className="num">{burnTotals.matched ? `${sol(burnTotals.matched.paid)} SOL` : <span className={styles.none}>n/a</span>}</dd>
              {burnTotals.matched && burnTotals.matched.received > ZERO && (
                <dd className={`num ${styles.statedNote}`}>
                  {pct(burnTotals.matched.paid, burnTotals.matched.received)}% of what it received.{treasury.statedBurn ? ` Stated: ${treasury.statedBurn.percentOfReceipts}%.` : ""}
                </dd>
              )}
            </div>
            <div>
              <dt>Arrived after the latest burn</dt>
              <dd className="num">{sol(burnTotals.receivedAfterLatestBurn)} SOL</dd>
            </div>
            <div>
              <dt>Burned in this period</dt>
              <dd className={`num ${styles.burnCell}`}>
                {units(burnTotals.burned, 2)} {symbol}
              </dd>
              {supplyNow !== null && supplyNow > ZERO && <dd className={styles.statedNote}>{percentOf(burnTotals.burned, supplyNow, 4)}% of the supply that exists today</dd>}
            </div>
          </dl>

          <div className={styles.supply}>
            <h3>Supply</h3>
            {supply.info && supplyNow !== null ? (
              <dl>
                <div>
                  <dt>Exists today</dt>
                  <dd className="num">
                    {units(supplyNow)} {symbol}
                  </dd>
                  <dd className="t-label">
                    Read from the mint{supply.at ? ` at ${new Date(supply.at).toISOString().slice(11, 16)} UTC` : ""}.{" "}
                    {supply.info.mintAuthority === null ? "The mint has no mint authority, so no more can be created." : "The mint has a mint authority, so more can be created."}
                  </dd>
                </div>
                {creation !== null && (
                  <div>
                    <dt>Fewer than at creation</dt>
                    <dd className="num">
                      {units(creation - supplyNow)} {symbol} <small>{percentOf(creation - supplyNow, creation, 2)}% of {units(creation, 0)}</small>
                    </dd>
                    <dd className="t-label">Derived, not read: {project.creationSupply!.provenance.source} Burns by any wallet since then are included.</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="t-support">{supply.error ?? "Reading the mint."}</p>
            )}
          </div>
        </section>
      )}

      {ready && (
        <div className={`page ${styles.pair}`}>
          {/* --- what else the income wallet moved --- */}
          <section aria-labelledby="other-title">
            <h2 id="other-title" className={styles.sectionTitle}>
              Outside the claims
            </h2>
            <p className="t-support">Transfers of the {roleOf(treasury.income, meta).toLowerCase()} in this period that were not part of a claim. Outgoing first.</p>
            {view.other.length === 0 ? (
              <p className={styles.emptyRow}>None in this period.</p>
            ) : (
              <ul className={styles.transfers}>
                {otherRows.map((t) => (
                  <li key={`${t.sig}:${t.ix}:${t.direction}`}>
                    <span className={t.direction === "out" ? "chip" : "chip chip-in"}>{t.direction === "out" ? "Sent" : "Received"}</span>
                    <span className="num">
                      {formatUnits(t.amount, t.decimals, { maxFraction: 9 })} {assetSymbol(t.asset === SOL_ASSET ? SOL_ASSET : t.asset, meta)}
                    </span>
                    <span className={styles.party}>
                      {t.direction === "out" ? "to " : "from "}
                      {t.counterparty ? (
                        <Link href={`/roots/${t.counterparty}`} className="link">
                          {roleOf(t.counterparty, meta)}
                        </Link>
                      ) : (
                        "an address the record does not name"
                      )}
                    </span>
                    <span className={`t-label num ${styles.when}`}>{utcStamp(t.blockTime)}</span>
                    <TxLink sig={t.sig} />
                  </li>
                ))}
              </ul>
            )}
            {view.other.length > 6 && (
              <button type="button" className="btn btn-quiet btn-small" aria-expanded={allOther} onClick={() => setAllOther((v) => !v)}>
                {allOther ? "Show fewer" : `Show all ${view.other.length} transfers`}
              </button>
            )}
          </section>

          {/* --- what was read, and what was not --- */}
          <section aria-labelledby="read-title">
            <h2 id="read-title" className={styles.sectionTitle}>
              What was read
            </h2>
            <p className="t-support num">{periodText}</p>
            <ul className={styles.read}>
              {histories.map((h) => {
                const stats = view.wallets[h.address];
                return (
                  <li key={h.address}>
                    <span>
                      <Link href={`/roots/${h.address}`} className="link">
                        {roleOf(h.address, meta)}
                      </Link>
                      <Address value={h.address} />
                    </span>
                    <span className="t-label num">
                      {stats?.counted ?? 0} transactions counted{stats?.failed ? `, ${stats.failed} failed ones left out` : ""}, {h.txs.length} loaded
                      {isExhausted(h) ? ", nothing older exists" : ""}.{" "}
                      {h.tokenAccounts === null ? "Its token accounts could not be listed." : h.tokenAccounts > 0 ? `Token accounts read: ${h.tokenAccountsScanned} of ${h.tokenAccounts}.` : ""}
                      {h.address !== treasury.income
                        ? ""
                        : h.tokenAccounts === null
                          ? " Tokens sent to them are not listed."
                          : h.tokenAccountsScanned < h.tokenAccounts
                            ? " Tokens sent to its other token accounts are not listed."
                            : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
            {unavailable > 0 && (
              <p className={styles.warning}>
                {unavailable} {unavailable === 1 ? "transaction was" : "transactions were"} listed by the provider but could not be loaded. {unavailable === 1 ? "It is" : "They are"} missing from every total on this page.
              </p>
            )}
            <p className="t-label">
              The roles of these wallets are stated by {project.name}. Agate reads their transfers. It does not vouch for the roles or for the policy, and it never asks for a signature.
            </p>
            {failed && (
              <p className={styles.warning} role="alert">
                {failed.error?.message ?? "The wallet history could not be read."}
              </p>
            )}
            <button type="button" className="btn btn-line btn-small" onClick={loadOlder} disabled={reading || (exhausted && !failed)}>
              {reading ? "Loading older activity" : failed ? "Try again" : exhausted ? "Nothing older to load" : "Load older activity"}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
