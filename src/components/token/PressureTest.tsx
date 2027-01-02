"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "@/components/Link";
import { STONE_COLOURS } from "@/lib/agate/palette";
import { bandPath, bandRadius, seedOf, stoneShape, type StoneShape } from "@/lib/agate/shape";
import { isReadExchange } from "@/lib/solana/exchanges";
import { DEX_PROGRAMS, labelFor } from "@/lib/solana/labels";
import { formatCompact, parseUnits, shareText, shortAddress } from "@/lib/solana/format";
import type { Concentration } from "@/lib/token/holders";
import { endOf, fallText, market, PRESSED_AT_FIRST, reserve, sell, standing, type Ladder, type Sale } from "@/lib/token/pressure";
import type { HolderCheckState } from "./useHolderCheck";
import { usePool } from "./usePool";
import { titleOf, type TokenView } from "./view";
import styles from "./PressureTest.module.css";

interface Props {
  mint: string;
  view: TokenView;
  conc: Concentration | null;
  holders: HolderCheckState;
}

const ZERO = BigInt(0);

/** An account of an exchange whose pools Agate cannot calculate with. */
const isUnread = (programs: TokenView["meta"]["ownerPrograms"]) => (owner: string) => {
  const program = programs[owner];
  if (isReadExchange(owner) || isReadExchange(program)) return false;
  const kind = labelFor(owner)?.kind;
  return (!!program && DEX_PROGRAMS.has(program)) || kind === "vault" || kind === "dex";
};

/**
 * What the pool would pay if chosen wallets sold, and what would be left of the price. The reader picks the
 * wallets. Everything after the reading of the pool is worked out in the browser, also the reader's own amount.
 */
export function PressureTest({ mint, view, conc, holders }: Props) {
  const wallets = holders.wallets;
  const { data, error, again } = usePool(mint, wallets.length > 0);
  /** The wallets that sell. Null until the reader chooses: then the largest ones do. */
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const [own, setOwn] = useState("");

  const trade = useMemo(() => (data ? market(data.pools, data.solRoot === null ? null : BigInt(data.solRoot)) : null), [data]);
  const place = useMemo(() => (data && trade && conc ? standing(trade.pools, data.left, conc.groups, isUnread(view.meta.ownerPrograms)) : null), [data, trade, conc, view.meta.ownerPrograms]);

  if (wallets.length === 0) return null;

  const why = error
    ? error
    : data?.tooMany
      ? `${view.symbol} is traded in too many pools for this test to look through them all.`
      : data && !trade
        ? `${view.symbol} has no pool this test can calculate with yet.`
        : place && !place.main
          ? `${view.symbol} trades in more or larger pools than this test can calculate with yet.`
          : !trade || !place
            ? "Reading the pools."
            : null;
  if (why || !trade || !place) {
    return (
      <section className={`page ${styles.section}`} aria-labelledby="pressure-test">
        <div className={`${styles.tile} ${styles.short}`}>
          <h2 id="pressure-test">Pressure test</h2>
          <p className="t-support" role="status">
            {why}
          </p>
          {error && (
            <button type="button" className="btn btn-line btn-small" onClick={again}>
              Try again
            </button>
          )}
        </div>
      </section>
    );
  }

  const first = (n: number) => wallets.slice(0, n).map((w) => w.address);
  const marked = holders.check?.wallets.filter((w) => w.signs.length > 0).map((w) => w.address) ?? [];
  const selling = chosen ?? new Set(first(PRESSED_AT_FIRST));
  const pressed = wallets.filter((w) => selling.has(w.address));
  const sale = sell(trade.ladder, pressed.reduce((s, w) => s + w.amount, ZERO));
  const toggle = (address: string) => {
    const next = new Set(selling);
    if (!next.delete(address)) next.add(address);
    setChosen(next);
  };

  const { main } = trade;
  const unit = main.quoteSymbol ?? shortAddress(main.quoteMint);
  const paid = (amount: bigint) => `${formatCompact(amount, main.quoteDecimals)} ${unit}`;
  const several = trade.paying.length > 1;
  /** More is sold than what was read of the pools can take, so the real end is somewhere below. */
  const end = endOf(trade.ladder);
  const beyond = sale.drained && trade.cut && end >= 1_000;
  const left = beyond ? end : sale.left;
  const sets: [string, string[]][] = [
    ["Largest", first(1)],
    ["Top 5", first(5)],
    ["Top 10", first(10)],
    [`All ${wallets.length}`, first(wallets.length)],
    ["With a warning sign", marked],
  ];
  const same = (list: string[]) => list.length === selling.size && list.every((a) => selling.has(a));
  const n = pressed.length;

  return (
    <section className={`page ${styles.section}`} aria-labelledby="pressure-test">
      <div className={styles.tile}>
        <div className={styles.head}>
          <h2 id="pressure-test">Pressure test</h2>
          <p className="t-support">What is left if the largest wallets sell? Pick who sells.</p>
          <div className={styles.sets} role="group" aria-label="Who sells">
            {sets
              .filter(([label, list], i) => list.length > 0 && (i === 0 || label.startsWith("All") || label.startsWith("With") || list.length < wallets.length))
              .map(([label, list]) => (
                <button key={label} type="button" aria-pressed={same(list)} onClick={() => setChosen(new Set(list))}>
                  {label}
                </button>
              ))}
            {n > 0 && (
              <button type="button" aria-pressed={false} onClick={() => setChosen(new Set())}>
                Nobody
              </button>
            )}
          </div>
        </div>

        <PressedStone mint={mint} wallets={wallets} selling={selling} left={left} onToggle={toggle} title={(a) => titleOf(a, view)} />

        <div className={styles.result}>
          <div role="status">
            <p className={styles.figure}>
              <span className="num">{left < 1_000_000 && !fallText(left).startsWith("under") ? `−${fallText(left)}` : fallText(left)}</span> <small>price</small>
            </p>
            <p className="t-support">{n === 0 ? "Nobody sells." : `if ${n === 1 ? "this wallet sells" : `these ${n} wallets sell`} everything, ${shareText(sale.sold, view.supply) ?? "n/a"} of the supply.`}</p>
          </div>
          <dl className={styles.money}>
            <div>
              <dt>Worth at today&apos;s price</dt>
              <dd className="num">{paid(sale.paper)}</dd>
            </div>
            <div data-main>
              <dt>What the {several ? "pools" : "pool"} would pay</dt>
              <dd className="num">{paid(sale.paid)}</dd>
            </div>
            <div>
              <dt>Left in the {several ? "pools" : "pool"}</dt>
              <dd className="num">{paid(reserve(sale.after))}</dd>
            </div>
          </dl>
          {beyond ? (
            <p className={styles.dry}>More is sold than Agate reads of these pools. The price would fall further than shown.</p>
          ) : (
            sale.drained && <p className={styles.dry}>The {several ? "pools" : "pool"} would be empty before all of it is sold.</p>
          )}
        </div>

        <ul className={styles.wallets} aria-label="The largest wallets">
          {wallets.map((w) => (
            <li key={w.address}>
              <button type="button" aria-pressed={selling.has(w.address)} onClick={() => toggle(w.address)}>
                <span>{titleOf(w.address, view)}</span>
                <small className="num">{shareText(w.amount, view.supply) ?? formatCompact(w.amount, view.decimals)}</small>
              </button>
            </li>
          ))}
        </ul>

        <OwnTokens own={own} onChange={setOwn} ladder={trade.ladder} sale={sale} view={view} paid={paid} />

        <p className={`t-label ${styles.foot}`}>
          {poolsText(trade.paying)} before fees and without new buyers.
          {smallerText(data?.left)}
          {place.others > ZERO && ` Other pools hold ${formatCompact(place.others, view.decimals)} ${view.symbol} and are not counted.`} It does not say that anyone will sell, and it is not advice.{" "}
          <Link href="/docs/methodology#pressure-test">How it is calculated</Link>
        </p>
      </div>
    </section>
  );
}

/** Which pools the sum is about. */
function poolsText(pools: { venue: string; curve: boolean }[]): string {
  if (pools.length === 1) return `Calculated with the ${pools[0].venue} ${pools[0].curve ? "curve" : "pool"} as it is now,`;
  const venues = [...new Set(pools.map((p) => p.venue))];
  const names = venues.length > 1 ? `${venues.slice(0, -1).join(", ")} and ${venues[venues.length - 1]}` : venues[0];
  return `Calculated with ${pools.length} pools at ${names} together as they are now,`;
}

/** Pools that were left out because there is little in them. */
function smallerText(left: { pools: number; part: number } | undefined): string {
  if (!left || left.pools === 0 || left.part < 1_000) return "";
  const part = left.part < 10_000 ? "under 1%" : `${Math.round(left.part / 10_000)}%`;
  return left.pools === 1 ? ` One smaller pool with ${part} of the money is left out.` : ` ${left.pools} smaller pools with ${part} of the money are left out.`;
}

/** What the reader's own amount brings now, and after the chosen wallets. Nothing typed here leaves the browser. */
function OwnTokens({ own, onChange, ladder, sale, view, paid }: { own: string; onChange: (v: string) => void; ladder: Ladder; sale: Sale; view: TokenView; paid: (v: bigint) => string }) {
  const typed = own.trim() === "" ? null : parseUnits(own, view.decimals);
  const wrong = own.trim() !== "" && typed === null;
  const tooMuch = typed !== null && view.supply !== null && typed > view.supply;
  const amount = typed !== null && !tooMuch ? typed : ZERO;
  return (
    <div className={styles.own}>
      <label>
        <span>Your {view.symbol}</span>
        <input inputMode="decimal" autoComplete="off" value={own} onChange={(e) => onChange(e.target.value)} placeholder="Amount" aria-describedby="own-note" aria-invalid={wrong || tooMuch || undefined} />
      </label>
      <dl>
        <div>
          <dt>If you go first</dt>
          <dd className="num">{amount > ZERO ? paid(sell(ladder, amount).paid) : "–"}</dd>
        </div>
        <div>
          <dt>If you go last</dt>
          <dd className="num">{amount > ZERO ? paid(sell(sale.after, amount).paid) : "–"}</dd>
        </div>
      </dl>
      <p id="own-note" className="t-label" role={wrong || tooMuch ? "alert" : undefined}>
        {wrong ? "Type a number, such as 250000." : tooMuch ? `There are not that many ${view.symbol}.` : "No wallet needed. What you type stays in this browser."}
      </p>
    </div>
  );
}

// --- the stone ----------------------------------------------------------------

const SIZE = 400;
const C = SIZE / 2;
const R = 158;
/** The ring of wallets, in parts of the outer radius. */
const RING = { outer: 1, inner: 0.84 };
/** The stone inside the ring at the full price. */
const INSIDE = 0.78;
/** How far a selling wallet moves out. */
const OUT = 15;
/** Room between two wallets, and the least a wallet takes, in radians. */
const GAP = 0.022;
const LEAST = 0.05;
const { dark, glow, pale } = STONE_COLOURS;
const LAYERS: [number, string][] = [
  [1, dark[3]],
  [0.95, glow[4]],
  [0.89, pale[0]],
  [0.83, glow[5]],
  [0.76, glow[2]],
  [0.67, glow[3]],
  [0.59, glow[0]],
  [0.5, dark[2]],
  [0.41, glow[1]],
  [0.33, dark[1]],
  [0.23, glow[4]],
  [0.13, pale[1]],
];

function segment(shape: StoneShape, from: number, to: number): string {
  const steps = Math.max(2, Math.ceil((to - from) / 0.06));
  const edge = (t: number, i: number) => {
    const th = from + ((to - from) * i) / steps;
    // Both edges follow the outline of the stone, so the ring is as thick everywhere.
    const r = (bandRadius(shape, 1, th) - (1 - t)) * R;
    return `${(C + Math.cos(th) * r).toFixed(1)} ${(C + Math.sin(th) * r).toFixed(1)}`;
  };
  const list = Array.from({ length: steps + 1 }, (_, i) => i);
  return `M${list.map((i) => edge(RING.outer, i)).join("L")}L${list.reverse().map((i) => edge(RING.inner, i)).join("L")}Z`;
}

/**
 * The token as a cut stone, its largest wallets as the ring around it, each as long as what it holds. Who sells
 * breaks out of the ring, and the stone shrinks to what is left of the price: its area is the price.
 * The buttons below do the same for a keyboard, so this is a picture with a shortcut for the pointer.
 */
function PressedStone({ mint, wallets, selling, left, onToggle, title }: { mint: string; wallets: HolderCheckState["wallets"]; selling: ReadonlySet<string>; left: number; onToggle: (a: string) => void; title: (a: string) => string }) {
  const shape = useMemo(() => stoneShape(seedOf(mint)), [mint]);
  const ring = useMemo(() => {
    const total = wallets.reduce((s, w) => s + w.amount, ZERO) || BigInt(1);
    const free = Math.PI * 2 - wallets.length * (GAP + LEAST);
    return wallets.reduce<{ address: string; d: string; dx: number; dy: number; end: number }[]>((list, w) => {
      const from = (list.at(-1)?.end ?? -Math.PI / 2) + GAP;
      const end = from + LEAST + free * (Number((w.amount * BigInt(1_000_000)) / total) / 1_000_000);
      const mid = (from + end) / 2;
      return [...list, { address: w.address, d: segment(shape, from, end), dx: Math.cos(mid) * OUT, dy: Math.sin(mid) * OUT, end }];
    }, []);
  }, [wallets, shape]);
  const layers = useMemo(() => LAYERS.map(([t, fill]) => ({ d: bandPath(shape, t, R * INSIDE * 2, 0), fill })), [shape]);
  const scale = Math.sqrt(Math.max(0, left) / 1_000_000);
  return (
    <svg className={styles.stone} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`The token as a stone, with its ${wallets.length} largest wallets as a ring around it. ${ring.filter((s) => selling.has(s.address)).length} of them sell, and ${fallText(1_000_000 - left)} of the price is left.`}>
      <g transform={`translate(${C - R * INSIDE} ${C - R * INSIDE})`}>
        <path className={styles.ghost} d={layers[0].d} />
        <g className={styles.inside} style={{ "--left": scale, transformOrigin: `${R * INSIDE}px ${R * INSIDE}px` } as CSSProperties}>
          {layers.map((l, i) => (
            <path key={i} d={l.d} fill={l.fill} />
          ))}
        </g>
      </g>
      {ring.map((s) => (
        <path
          key={s.address}
          d={s.d}
          className={styles.piece}
          data-sells={selling.has(s.address) || undefined}
          style={{ "--dx": `${s.dx.toFixed(1)}px`, "--dy": `${s.dy.toFixed(1)}px` } as CSSProperties}
          onClick={() => onToggle(s.address)}
        >
          <title>{title(s.address)}</title>
        </path>
      ))}
    </svg>
  );
}
