"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { SupplyExample } from "@/lib/home/supply";
import styles from "./SupplyFigure.module.css";

/*
 * A made-up supply, drawn as a thousand squares, and what four events do to it:
 * created, bought back, burned, locked. The squares the treasury bought are
 * shown again, enlarged, because a hundredth of a supply is too small to read.
 *
 * The squares are decoration for a sighted reader. The text and the ledger next
 * to them say the same thing in words and numbers.
 */

const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const motionReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const r = (n: number) => Math.round(n * 100) / 100;

interface Plan {
  wide: boolean;
  width: number;
  size: number;
  gridHeight: number;
  /** Squares grouped by the order they appear in: columns when wide, rows when narrow. */
  bands: { key: number; cells: { i: number; x: number; y: number }[] }[];
  /** The frame around the squares that were bought back. */
  frame: { x: number; y: number; w: number; h: number };
  big: { pitch: number; size: number; width: number; left: number };
}

/** How far the enlarged squares sit below the grid. */
const DROP = 52;

function plan(width: number, squares: number, bought: number): Plan {
  const wide = width >= 720;
  const cols = wide ? 100 : 40;
  const rows = Math.ceil(squares / cols);
  const pitch = width / cols;
  const gap = wide ? Math.max(2, Math.round(pitch * 0.24)) : 2;
  const size = pitch - gap;
  // Wide: filled column by column, so the last hundredth is the last column. Narrow: row by row.
  const at = (i: number) => (wide ? { col: Math.floor(i / rows), row: i % rows } : { col: i % cols, row: Math.floor(i / cols) });
  const bands = new Map<number, { i: number; x: number; y: number }[]>();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < squares; i++) {
    const { col, row } = at(i);
    const x = r(col * pitch);
    const y = r(row * pitch);
    const band = wide ? col : row;
    if (!bands.has(band)) bands.set(band, []);
    bands.get(band)!.push({ i, x, y });
    if (i >= squares - bought) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + size);
      y1 = Math.max(y1, y + size);
    }
  }
  const bigPitch = wide ? 46 : Math.min(46, Math.floor(width / bought));
  const bigSize = bigPitch - (wide ? 9 : 6);
  const bigWidth = bought * bigPitch - (bigPitch - bigSize);
  return {
    wide,
    width,
    size: r(size),
    gridHeight: r(rows * pitch - gap),
    bands: [...bands].map(([key, cells]) => ({ key, cells })),
    // The frame keeps inside the drawing on the side where the squares reach its edge.
    frame: { x: x0 - 2.5, y: y0 - 2.5, w: Math.min(x1 + 2.5, width - 0.5) - (x0 - 2.5), h: y1 - y0 + 5 },
    big: { pitch: bigPitch, size: bigSize, width: bigWidth, left: wide ? width - bigWidth : 0 },
  };
}

export function SupplyFigure({ steps, squares, bought, burned, locked, perSquare }: SupplyExample) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [seen, setSeen] = useState(false);
  const [auto, setAuto] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const still = useSyncExternalStore(subscribeMotion, motionReduced, () => true);
  const last = steps.length - 1;

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && entry.intersectionRatio >= 0.3 && setSeen(true), { threshold: [0, 0.3] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Once in view the example plays through by itself, one event at a time, and then rests on the last.
  useEffect(() => {
    if (!seen || still || choice !== null || auto >= last) return;
    const id = window.setTimeout(() => setAuto((s) => s + 1), auto === 0 ? 1500 : 1900);
    return () => window.clearTimeout(id);
  }, [seen, still, choice, auto, last]);

  const step = choice ?? (still ? last : auto);
  const view = useMemo(() => (width > 0 ? plan(width, squares, bought) : null), [width, squares, bought]);
  const current = steps[step];
  const firstBought = squares - bought;

  const kind = (i: number) => {
    if (i < firstBought) return undefined;
    const k = i - firstBought;
    return k < burned ? styles.burned : k < burned + locked ? styles.locked : styles.kept;
  };

  return (
    <div className={styles.block}>
      <div className={styles.bar}>
        <p className={styles.source}>A made-up example, not a real token. Each square stands for {perSquare} tokens.</p>
        <ol className={styles.steps} aria-label="Events in the example">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button type="button" aria-pressed={i === step} data-done={i < step || undefined} onClick={() => setChoice(i)}>
                <span className="num">{i + 1}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div
        ref={wrap}
        className={styles.figure}
        data-seen={seen || undefined}
        data-mode={view?.wide === false ? "narrow" : "wide"}
        data-bought={step >= 1 || undefined}
        data-burned={step >= 2 || undefined}
        data-locked={step >= 3 || undefined}
      >
        {view && (
          <>
            <svg className={styles.grid} width={view.width} height={view.gridHeight + 4} viewBox={`0 -2 ${view.width} ${view.gridHeight + 4}`} aria-hidden="true" focusable="false">
              {view.bands.map((band) => (
                <g key={band.key} className={styles.band} style={{ "--d": band.key } as React.CSSProperties}>
                  {band.cells.map((c) => (
                    <rect key={c.i} x={c.x} y={c.y} width={view.size} height={view.size} className={kind(c.i)} />
                  ))}
                </g>
              ))}
              <rect className={styles.frame} x={view.frame.x} y={view.frame.y} width={view.frame.w} height={view.frame.h} fill="none" />
            </svg>

            <div className={styles.lower}>
              <div className={styles.enlarged} style={{ width: view.big.width }}>
                <svg width={view.big.width} height={view.big.size} viewBox={`0 0 ${view.big.width} ${view.big.size}`} aria-hidden="true" focusable="false">
                  {/* From the bought squares in the grid down to their enlarged copies. */}
                  <path
                    className={styles.wedge}
                    fill="none"
                    d={`M${r(view.frame.x - view.big.left)} ${-DROP + 6} L0 -8 M${r(view.frame.x + view.frame.w - view.big.left)} ${-DROP + 6} L${view.big.width} -8`}
                  />
                  {Array.from({ length: bought }, (_, k) => (
                    <rect
                      key={k}
                      x={k * view.big.pitch + 0.75}
                      y={0.75}
                      width={view.big.size - 1.5}
                      height={view.big.size - 1.5}
                      className={`${styles.bigCell} ${kind(firstBought + k)}`}
                      style={{ "--k": k } as React.CSSProperties}
                    />
                  ))}
                </svg>
                <ul className={styles.groups}>
                  {current.groups.map((g, gi) => (
                    <li key={`${current.key}-${gi}`} style={{ width: g.span * view.big.pitch - (view.big.pitch - view.big.size), marginRight: view.big.pitch - view.big.size }} data-tone={g.tone}>
                      <span className="num">{g.value}</span>
                      {g.label}
                    </li>
                  ))}
                </ul>
              </div>

              <div className={styles.panel} aria-live={choice === null ? "off" : "polite"}>
                <p className={styles.title}>{current.title}</p>
                <p className={styles.text}>{current.text}</p>
              </div>
            </div>
          </>
        )}
      </div>

      <dl className={styles.ledger} aria-label={`The supply after step ${step + 1}, ${current.label.toLowerCase()}`}>
        {current.ledger.map((row) => (
          <div key={row.label} data-tone={row.tone}>
            <dt>{row.label}</dt>
            <dd>
              <span className="num">{row.value}</span>
              <small>{row.note ?? "\u00a0"}</small>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
