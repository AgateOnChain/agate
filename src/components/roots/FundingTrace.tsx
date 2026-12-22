"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiFailure, getJson } from "@/lib/client/api";
import { kindLabel } from "@/lib/graph/model";
import { documentedWallet } from "@/lib/registry/projects";
import { MAX_TRACE_STEPS, nextStep, type FundingHop, type TraceEnd } from "@/lib/roots/funding";
import { formatUnits, shortAddress, utcStamp } from "@/lib/solana/format";
import { PROGRAMS } from "@/lib/solana/labels";
import { SOL_DECIMALS } from "@/lib/solana/types";
import { Address } from "../Address";
import styles from "./FundingTrace.module.css";

/*
 * Follows the first SOL an address received back to its sender, then that
 * sender's first SOL, a few steps at most. Every step is one request, so the
 * trace grows on screen as it is read and can be stopped at any point.
 *
 * It only starts when asked: reading the oldest transactions of several
 * addresses costs the provider more than opening a page should.
 */

interface Step {
  address: string;
  hop?: FundingHop;
  error?: string;
}

// The exact amount: this line is a record of one transfer, not a summary.
const sol = (lamports: string) => formatUnits(lamports, SOL_DECIMALS, { maxFraction: SOL_DECIMALS });

function nameFor(address: string, hop: FundingHop | undefined): string | undefined {
  const doc = documentedWallet(address);
  if (doc) return `${doc.project.name} ${doc.wallet.role.toLowerCase()}`;
  return hop?.labels[address]?.name;
}

function endText(end: TraceEnd, hop: FundingHop | undefined): string {
  switch (end.reason) {
    case "depth":
      return `Agate stops after ${MAX_TRACE_STEPS} steps. Open this address to trace on from there.`;
    case "no-history":
      return "This address has no finalized transactions, so nothing can be said about its first SOL.";
    case "no-incoming":
      return "Its oldest transactions show no SOL arriving from another address.";
    case "too-much-history":
      return `This address has more than ${end.read.toLocaleString("en-US")} transactions, more than Agate reads for one step. Very busy addresses are often services such as exchanges, but Agate does not know what this one is.`;
    case "no-sender":
      return "Its first SOL arrived through a program, and the transaction does not name a single sender. Open the transaction to see every balance that changed.";
    case "program-held": {
      const label = end.program ? hop?.labels[end.program]?.name : undefined;
      return `This account can only be moved by a program${label ? ` (${label})` : ""}. What funded it says nothing about the wallet it paid, so the trace ends here.`;
    }
    case "loop":
      return "This address is already in the trace above.";
  }
}

export function FundingTrace({ address }: { address: string }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [end, setEnd] = useState<TraceEnd | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => () => stop.current?.abort(), []);

  async function run(from: string, prior: Step[]) {
    stop.current?.abort();
    const controller = new AbortController();
    stop.current = controller;
    setRunning(true);
    setEnd(null);
    let list = prior;
    let current = from;
    const seen = new Set(prior.map((s) => s.address));
    try {
      while (true) {
        seen.add(current);
        list = [...list, { address: current }];
        setSteps(list);
        let hop: FundingHop;
        try {
          hop = await getJson<FundingHop>(`/api/account/${current}/funding`, controller.signal);
        } catch (err) {
          if ((err as Error).name === "AbortError") return;
          const message = err instanceof ApiFailure ? err.message : "The oldest transactions of this address could not be read.";
          list = list.map((s, i) => (i === list.length - 1 ? { ...s, error: message } : s));
          setSteps(list);
          return;
        }
        list = list.map((s, i) => (i === list.length - 1 ? { ...s, hop } : s));
        setSteps(list);
        const step = nextStep(hop, seen, list.length);
        if ("end" in step) {
          setEnd(step.end);
          return;
        }
        current = step.next;
      }
    } finally {
      if (stop.current === controller) setRunning(false);
    }
  }

  function halt() {
    stop.current?.abort();
    setRunning(false);
    // The step that was still being read has nothing to show.
    setSteps((list) => list.filter((s) => s.hop || s.error));
  }

  const last = steps[steps.length - 1];
  // A trace can end at the sender of the last step: an address that is shown but not read.
  const terminal = end && (end.reason === "program-held" || end.reason === "loop" || end.reason === "depth") ? last?.hop?.funding?.sources[0] : undefined;

  return (
    <section className={styles.trace} aria-labelledby="funding-title">
      <div className={styles.head}>
        <div>
          <h2 id="funding-title" className={styles.title}>
            Where the first SOL came from
          </h2>
          <p className={styles.lead}>
            Every address needs SOL before it can do anything. This follows the first SOL this address received back to its sender, then that sender&apos;s first SOL, {MAX_TRACE_STEPS} steps at most.
          </p>
        </div>
        <p className={styles.acts}>
          {steps.length === 0 && (
            <button type="button" className="btn btn-line" onClick={() => run(address, [])}>
              Trace the first funding
            </button>
          )}
          {running && (
            <button type="button" className="btn btn-quiet btn-small" onClick={halt}>
              Stop
            </button>
          )}
          {!running && steps.length > 0 && (
            <button type="button" className="btn btn-quiet btn-small" onClick={() => run(address, [])}>
              Read again
            </button>
          )}
        </p>
      </div>

      {steps.length > 0 && (
        <ol className={styles.chain}>
          {steps.map((step, i) => {
            const f = step.hop?.funding;
            const name = nameFor(step.address, step.hop);
            const kind = step.hop?.accounts[step.address]?.kind;
            const isLast = i === steps.length - 1;
            const source = f?.sources[0];
            const viaProgram = source && source.program !== PROGRAMS.system ? (step.hop?.labels[source.program]?.name ?? shortAddress(source.program)) : null;
            return (
              <li key={step.address} data-first={i === 0 || undefined}>
                <div className={styles.who}>
                  <span className={styles.step}>{i === 0 ? "This address" : `Step ${i}: sent the first SOL above`}</span>
                  {name && (i === 0 ? <strong>{name}</strong> : <Link href={`/roots/${step.address}`}>{name}</Link>)}
                  <span className={styles.addr}>
                    <Address value={step.address} head={8} tail={8} />
                    {kind && <span className="chip">{kindLabel(kind)}</span>}
                    {i > 0 && (
                      <Link className="link" href={`/roots/${step.address}`}>
                        Open in Roots
                      </Link>
                    )}
                  </span>
                </div>

                {!step.hop && !step.error && (
                  <p className={styles.reading} role="status">
                    Reading its oldest transactions.
                  </p>
                )}

                {step.error && (
                  <p className={styles.problem} role="alert">
                    {step.error}{" "}
                    <button type="button" className="link" onClick={() => run(step.address, steps.slice(0, i))}>
                      Try again
                    </button>
                  </p>
                )}

                {f && (
                  <p className={styles.fact}>
                    {source ? (
                      <>
                        First SOL: <strong className="num">{sol(f.received)} SOL</strong> on {utcStamp(f.blockTime)}
                        {f.sources.length > 1 ? `, from ${f.sources.length} senders in one transaction. The largest is followed.` : "."}
                        {viaProgram ? ` Moved by ${viaProgram}.` : ""}
                        {source.basis === "balance-change" ? " The sender is derived from balances before and after, not from a transfer instruction." : ""}
                      </>
                    ) : (
                      <>
                        First SOL: <strong className="num">{sol(f.unattributed)} SOL</strong> on {utcStamp(f.blockTime)}.
                      </>
                    )}{" "}
                    <Link className="link" href={`/tx/${f.sig}`}>
                      Open the transaction
                    </Link>
                  </p>
                )}

                {isLast && end && !terminal && <p className={styles.ending}>{endText(end, step.hop)}</p>}
              </li>
            );
          })}

          {terminal && end && (
            <li data-end>
              <div className={styles.who}>
                <span className={styles.step}>Sent the first SOL above</span>
                {nameFor(terminal.address, last?.hop) && <Link href={`/roots/${terminal.address}`}>{nameFor(terminal.address, last?.hop)}</Link>}
                <span className={styles.addr}>
                  <Address value={terminal.address} head={8} tail={8} />
                  {last?.hop?.accounts[terminal.address] && <span className="chip chip-held">{kindLabel(last.hop.accounts[terminal.address].kind)}</span>}
                  <Link className="link" href={`/roots/${terminal.address}`}>
                    Open in Roots
                  </Link>
                </span>
              </div>
              <p className={styles.ending}>{endText(end, last?.hop)}</p>
            </li>
          )}
        </ol>
      )}

      <p className={styles.caution}>
        A first funding shows where an address got its first SOL. It does not show who controls either address: exchanges, apps and other people fund wallets they do not own.
      </p>
    </section>
  );
}
