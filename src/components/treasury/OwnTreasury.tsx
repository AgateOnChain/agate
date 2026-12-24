import { AGATE_TOKEN } from "@/lib/registry/agate";
import { allotLines } from "@/lib/treasury/flow";
import { FlowFigure, type FlowPart } from "./FlowFigure";
import styles from "./OwnTreasury.module.css";

/*
 * Agate's own treasury before its token exists. Nothing here is a figure:
 * the drawing shows the route fees will take as dotted lines, and the list
 * says what is published and what is not.
 */

const LINES = 50;

/** The route fees will take, drawn before anything has travelled it. */
export function PlannedFlow() {
  const split = AGATE_TOKEN.plannedSplit;
  // The part that buys and burns comes first: only the first part can continue into a second stage.
  const stated = split ? [...split.parts].sort((a, b) => Number(Boolean(b.burns)) - Number(Boolean(a.burns))) : null;
  const counts = stated ? allotLines(stated.map((p) => BigInt(Math.round(p.percent * 1000))), LINES) : [];
  const parts: FlowPart[] = stated
    ? stated.map((p, i) => ({ key: p.label, label: p.label, amount: `${p.percent}%`, note: "Stated. Nothing sent yet.", lines: counts[i], tone: "dotted" }))
    : [{ key: "open", label: "Where the fees go", amount: "Not decided", lines: LINES, tone: "dotted", open: true }];
  const burns = stated?.[0]?.burns ? counts[0] : 0;

  return (
    <div className={`ground ${styles.route}`}>
      <FlowFigure
        planned
        lines={LINES}
        source={{ label: "Creator fees", amount: "Nothing to claim yet" }}
        hub={{ label: "Agate fee wallet", amount: "Not published" }}
        parts={parts}
        burn={burns ? { label: `Burned ${AGATE_TOKEN.symbol}`, amount: "Nothing burned yet", lines: burns } : null}
      />
    </div>
  );
}

/** The four things to know before the token exists, for the home page. The treasury page has the whole list. */
export function LaunchBrief() {
  const { symbol, plannedSplit } = AGATE_TOKEN;
  const facts = [
    { term: "Token", value: `$${symbol}`, note: "Not launched. Whatever trades under this name today is not from Agate." },
    { term: "Contract address", value: "Coming soon", note: "It is published on this site first. Compare every character." },
    { term: "Fee split", value: plannedSplit ? "Published" : "Not decided", note: "It is published here before the token launches." },
    { term: "Wallets", value: "Not published", note: "Every wallet that receives a share is listed at launch." },
  ];
  return (
    <dl className={styles.brief}>
      {facts.map((f) => (
        <div key={f.term}>
          <dt>{f.term}</dt>
          <dd>
            {f.value}
            <small>{f.note}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What is published about the token, and what is not yet. */
export function LaunchFacts() {
  const split = AGATE_TOKEN.plannedSplit;
  return (
    <dl className={styles.facts}>
      <div>
        <dt>Token</dt>
        <dd>
          <span className="exact">${AGATE_TOKEN.symbol}</span>
          <span className="chip">Not launched</span>
        </dd>
      </div>
      <div>
        <dt>Contract address</dt>
        <dd>
          Coming soon.
          <small>Anything offered as ${AGATE_TOKEN.symbol} today does not come from this project.</small>
        </dd>
      </div>
      <div>
        <dt>Fee split</dt>
        <dd>
          {split ? split.parts.map((p) => `${p.percent}% ${p.label.toLowerCase()}`).join(", ") + "." : "Not decided."}
          <small>{split ? `Stated by Agate on ${split.statedOn}. Nothing has been sent yet.` : "It is published here before the token launches."}</small>
        </dd>
      </div>
      <div>
        <dt>Wallets</dt>
        <dd>
          Not published.
          <small>The fee wallet and every wallet that receives a share are listed here at launch.</small>
        </dd>
      </div>
      <div>
        <dt>Burned and locked</dt>
        <dd>
          Nothing yet.
          <small>Burns are read from the chain once the token exists. If tokens are ever locked, the address that holds them is published here.</small>
        </dd>
      </div>
    </dl>
  );
}
