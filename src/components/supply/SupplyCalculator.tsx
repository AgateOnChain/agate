"use client";

import { useId, useState, type CSSProperties } from "react";
import sheet from "@/components/Sheet.module.css";
import { formatUnits, percentOf } from "@/lib/solana/format";
import { checkSupply, EXAMPLE_SUPPLY, readSupply, type SupplyState } from "@/lib/supply/model";
import styles from "./SupplyCalculator.module.css";

/*
 * A calculator for the three things that happen to a supply: a treasury buys
 * tokens back, burns some and locks some. It starts with the made-up example
 * the rest of the site uses and says so. All arithmetic is the supply model's,
 * in whole tokens. Fractions appear only as widths of the bars.
 */

type Field = keyof SupplyState;

const FIELDS: { key: Field; label: string; help: string }[] = [
  { key: "created", label: "Supply at creation", help: "How many tokens were created." },
  { key: "boughtBack", label: "Bought back", help: "What the treasury acquired from the market." },
  { key: "burned", label: "Burned", help: "How much of the bought-back amount was destroyed." },
  { key: "locked", label: "Locked", help: "How much of the bought-back amount cannot move." },
];

const ZERO = BigInt(0);
const MAX_DIGITS = 24;

const n = (v: bigint) => formatUnits(v, 0);
const pct = (v: string | null) => (v === null ? null : `${v.replace(/\.?0+$/, "") || "0"}%`);
/** A share between 0 and 1 for drawing only. */
const ratio = (part: bigint, whole: bigint) => (whole === ZERO ? 0 : Number((part * BigInt(1000000)) / whole) / 1000000);

function parse(text: string): bigint | null {
  const digits = text.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(digits) || digits.length > MAX_DIGITS) return null;
  return BigInt(digits);
}

const asText = (s: SupplyState): Record<Field, string> => ({ created: n(s.created), boughtBack: n(s.boughtBack), burned: n(s.burned), locked: n(s.locked) });

export function SupplyCalculator() {
  const id = useId();
  const [text, setText] = useState<Record<Field, string>>(() => asText(EXAMPLE_SUPPLY));
  const [shown, setShown] = useState<SupplyState>(EXAMPLE_SUPPLY);

  const parsed = { created: parse(text.created), boughtBack: parse(text.boughtBack), burned: parse(text.burned), locked: parse(text.locked) };
  const complete = parsed.created !== null && parsed.boughtBack !== null && parsed.burned !== null && parsed.locked !== null;
  const problem = complete ? checkSupply(parsed as SupplyState) : null;
  const valid = complete && !problem;
  const isExample = FIELDS.every((f) => parsed[f.key] === EXAMPLE_SUPPLY[f.key]);

  const errors: Partial<Record<Field, string>> = {};
  for (const f of FIELDS) if (parsed[f.key] === null) errors[f.key] = text[f.key].trim() === "" ? "Enter a number of tokens." : "Enter a whole number of tokens, without decimals.";
  if (problem === "bought-back-exceeds-created") errors.boughtBack = "A treasury cannot buy back more than was created.";
  if (problem === "used-exceeds-bought-back") errors.locked = "Burned and locked together cannot be more than what was bought back.";
  const invalid = (key: Field) => !!errors[key] || (problem === "used-exceeds-bought-back" && key === "burned");

  function change(key: Field, value: string) {
    const next = { ...text, [key]: value };
    setText(next);
    const p = { created: parse(next.created), boughtBack: parse(next.boughtBack), burned: parse(next.burned), locked: parse(next.locked) };
    if (p.created !== null && p.boughtBack !== null && p.burned !== null && p.locked !== null && !checkSupply(p as SupplyState)) setShown(p as SupplyState);
  }

  function tidy(key: Field) {
    const v = parse(text[key]);
    if (v !== null && text[key] !== n(v)) setText({ ...text, [key]: n(v) });
  }

  function reset() {
    setText(asText(EXAMPLE_SUPPLY));
    setShown(EXAMPLE_SUPPLY);
  }

  const r = readSupply(shown);
  const boughtShare = ratio(shown.boughtBack, shown.created);
  const parts = [
    { key: "burned", label: "Burned", value: r.burned, share: pct(r.shares.burnedOfBoughtBack), tone: styles.burned },
    { key: "locked", label: "Locked", value: r.locked, share: pct(percentOf(r.locked, shown.boughtBack, 4)), tone: styles.locked },
    { key: "kept", label: "Kept by the treasury", value: r.treasury, share: pct(percentOf(r.treasury, shown.boughtBack, 4)), tone: styles.kept },
  ];

  const of = (share: string | null, whole: string) => (share ? `, ${share} of ${whole}` : "");
  const rows: { label: string; value: string; how: string; tone?: "burn" | "held" }[] = [
    { label: "Total supply", value: n(r.total), how: "Supply at creation less what was burned. This is the number a mint reports." },
    { label: "Can change hands", value: `${n(r.movable)}${of(pct(r.shares.movableOfTotal), "the total supply")}`, how: "Total supply less what is locked." },
    { label: "Held by everyone else", value: `${n(r.float)}${of(pct(r.shares.floatOfTotal), "the total supply")}`, how: "Total supply less what is locked and what the treasury kept." },
    { label: "Kept by the treasury", value: `${n(r.treasury)}${of(pct(r.shares.treasuryOfTotal), "the total supply")}`, how: "Bought back and neither burned nor locked. The treasury can move it." },
    { label: "Locked", value: `${n(r.locked)}${of(pct(r.shares.lockedOfTotal), "the total supply")}`, how: "Still part of the total supply. It cannot move while the lock holds.", tone: "held" },
    { label: "Burned", value: `${n(r.burned)}${of(pct(r.shares.burnedOfCreated), "the supply at creation")}`, how: "Destroyed. It is no longer part of the total supply.", tone: "burn" },
  ];

  return (
    <div className={styles.calc}>
      <div className={styles.bar}>
        <p>
          {isExample
            ? "These numbers are a made-up example, not a real token. Change them to try your own."
            : "These are your own numbers. Nothing here is read from a chain, and nothing you type leaves this page."}
        </p>
        <button type="button" className="btn btn-line btn-small" onClick={reset} disabled={isExample}>
          Back to the example
        </button>
      </div>

      <div className={styles.body}>
        <form className={styles.fields} onSubmit={(e) => e.preventDefault()} noValidate>
          {FIELDS.map((f) => (
            <div key={f.key} className={styles.field}>
              <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
              <input
                id={`${id}-${f.key}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                className="num"
                value={text[f.key]}
                maxLength={MAX_DIGITS + 10}
                aria-invalid={invalid(f.key) || undefined}
                aria-describedby={`${id}-${f.key}-help${errors[f.key] ? ` ${id}-${f.key}-error` : ""}${f.key === "burned" && problem === "used-exceeds-bought-back" ? ` ${id}-locked-error` : ""}`}
                onChange={(e) => change(f.key, e.target.value)}
                onBlur={() => tidy(f.key)}
              />
              <p id={`${id}-${f.key}-help`} className={styles.help}>
                {f.help}
              </p>
              {errors[f.key] && (
                <p id={`${id}-${f.key}-error`} className={styles.error} role="alert">
                  {errors[f.key]}
                </p>
              )}
            </div>
          ))}
        </form>

        <div className={styles.result} data-stale={!valid || undefined}>
          {!valid && <p className={styles.stale}>The numbers on the left do not add up yet. This still shows the last ones that did.</p>}

          <div className={styles.scale}>
            <p className={styles.caption}>
              <span>
                Supply at creation <strong className="num">{n(shown.created)}</strong>
              </span>
              <span>
                Bought back <strong className="num">{n(shown.boughtBack)}</strong>
                {pct(r.shares.boughtBackOfCreated) ? `, ${pct(r.shares.boughtBackOfCreated)} of the supply at creation` : ""}
              </span>
            </p>
            <div className={styles.track} aria-hidden="true">
              <span className={styles.others} style={{ flexGrow: 1 - boughtShare }} />
              <span className={styles.bought} style={{ flexGrow: boughtShare }} data-on={shown.boughtBack > ZERO || undefined} />
            </div>
            <div className={styles.wedge} aria-hidden="true" style={{ "--from": `${(1 - boughtShare) * 100}%` } as CSSProperties} data-on={shown.boughtBack > ZERO || undefined} />
            <div className={styles.track} aria-hidden="true" data-empty={shown.boughtBack === ZERO || undefined}>
              {parts.map((p) => (
                <span key={p.key} className={p.tone} style={{ flexGrow: ratio(p.value, shown.boughtBack) }} data-on={p.value > ZERO || undefined} />
              ))}
            </div>
            <ul className={styles.legend}>
              {parts.map((p) => (
                <li key={p.key}>
                  <span className={`${styles.swatch} ${p.tone}`} aria-hidden="true" />
                  <span>
                    {p.label}
                    <strong className="num">{n(p.value)}</strong>
                    <small>{p.share ? `${p.share} of what was bought back` : "Nothing was bought back"}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <dl className={`${sheet.facts} ${styles.ledger}`}>
            {rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd className={`num ${row.tone === "burn" && r.burned > ZERO ? styles.burnText : ""}`}>{row.value}</dd>
                <dd className={sheet.from}>{row.how}</dd>
              </div>
            ))}
          </dl>
          <p className="visually-hidden" role="status">
            {valid ? `Total supply ${n(r.total)}. ${n(r.float)} held by everyone else.` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
