"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Candle } from "@/lib/market/candles";
import { axisPrice, candleWords, cursorLabels, cursorStep, layoutChart, nearestMark, priceDecimals, shortUtc, sizeLabel, type ChartBox, type ChartLayout } from "@/lib/market/chart";
import { usdCompact } from "@/lib/market/format";
import styles from "./TokenPrice.module.css";

/** The room a label keeps before its text. */
const PAD = 7;
const snap = (v: number) => Math.round(v) + 0.5;

interface Props {
  /** The source's candles, oldest first. */
  candles: Candle[];
  /** Seconds one of them covers. */
  step: number;
  /** What the chart is, for a reader who cannot see it. */
  label: string;
  /** The text under the chart. It is told how many seconds a drawn candle covers. */
  caption: ReactNode;
  /** Kept in the page but not shown, so that coming back to it does not play its arrival again. */
  hidden?: boolean;
}

/**
 * A candle chart in paper and ink. A hollow candle closed at or above its open, a filled one
 * below it, so nothing depends on colour. One candle is always under the cursor, the newest
 * unless the reader moves it with a pointer, a finger or the arrow keys, and its figures
 * stand above the chart.
 */
export function PriceChart({ candles, step, label, caption, hidden }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<ChartBox | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  // A candle picked in one period is another moment in the next.
  const [pickedIn, setPickedIn] = useState(step);
  if (pickedIn !== step) {
    setPickedIn(step);
    setPicked(null);
  }
  const [arrive, setArrive] = useState<"wait" | "run" | "done">("wait");

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const width = Math.floor(el.clientWidth);
      const height = Math.floor(el.clientHeight);
      // While the chart is put away it has no size. The last drawing is kept for its return.
      if (width === 0 || height === 0) return;
      setBox((old) => (old && old.width === width && old.height === height ? old : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => (box ? layoutChart(candles, step, box) : null), [candles, step, box]);
  const decimals = useMemo(() => priceDecimals(candles), [candles]);
  const ready = layout !== null;

  // The candles grow in once, when the chart is first looked at.
  useEffect(() => {
    const el = stage.current;
    if (!el || !ready) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setArrive((a) => (a === "wait" ? "run" : a)), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [ready]);

  const count = layout ? layout.marks.length : 0;
  const stagger = Math.min(9, 900 / Math.max(1, count));
  useEffect(() => {
    if (arrive !== "run") return;
    // Afterwards a candle the source adds, or a chart drawn anew for another width, appears at once.
    const id = window.setTimeout(() => setArrive("done"), count * stagger + 900);
    return () => window.clearTimeout(id);
  }, [arrive, count, stagger]);

  const index = picked !== null && picked < count ? picked : count - 1;

  return (
    <figure className={styles.figure} hidden={hidden}>
      <div className={styles.bar}>{layout && <Readout candle={layout.candles[index]} size={layout.size} decimals={decimals} />}</div>
      <div
        ref={stage}
        className={styles.stage}
        data-arrive={arrive === "wait" ? undefined : arrive}
        style={{ "--stagger": `${stagger}ms`, "--count": count } as CSSProperties}
        {...(layout && sliderProps(layout, index, label, setPicked))}
      >
        {layout && box && <Drawing layout={layout} box={box} index={index} />}
      </div>
      <figcaption className={styles.source}>{caption}</figcaption>
    </figure>
  );
}

/** What makes the chart a control: one candle is its value, and pointer, finger and keys choose it. */
function sliderProps(layout: ChartLayout, index: number, label: string, pick: (i: number | null) => void) {
  const count = layout.marks.length;
  const at = (e: PointerEvent<HTMLDivElement>) => pick(nearestMark(layout, e.clientX - e.currentTarget.getBoundingClientRect().left));
  return {
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-orientation": "horizontal" as const,
    "aria-valuemin": 1,
    "aria-valuemax": count,
    "aria-valuenow": index + 1,
    "aria-valuetext": candleWords(layout.candles[index], layout.size),
    onPointerMove: at,
    onPointerDown: at,
    // A mouse that leaves hands the cursor back to the newest candle. A finger that lifts leaves it where it was put.
    onPointerLeave: (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "mouse") pick(null);
    },
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const next = cursorStep(index, e.key, count);
      if (next === null) return;
      e.preventDefault();
      pick(next);
    },
  };
}

/** The figures of the candle under the cursor, all with the same decimals so they keep their width as the cursor moves. */
function Readout({ candle, size, decimals }: { candle: Candle; size: number; decimals: number }) {
  const [time, open, high, low, close, volume] = candle;
  return (
    <dl className={styles.readout}>
      <div className={styles.when}>
        <dt>Candle of {sizeLabel(size)}</dt>
        <dd className="num">{shortUtc(time)}</dd>
      </div>
      <div>
        <dt>Open</dt>
        <dd className="num">{axisPrice(open, decimals)}</dd>
      </div>
      <div>
        <dt>High</dt>
        <dd className="num">{axisPrice(high, decimals)}</dd>
      </div>
      <div>
        <dt>Low</dt>
        <dd className="num">{axisPrice(low, decimals)}</dd>
      </div>
      <div>
        <dt>Close</dt>
        <dd className="num">{axisPrice(close, decimals)}</dd>
      </div>
      <div>
        <dt>Volume</dt>
        <dd className="num">{usdCompact(volume)}</dd>
      </div>
    </dl>
  );
}

/** The picture itself. Everything in it is also in the figures above and in the table, so it is hidden from screen readers. */
function Drawing({ layout, box, index }: { layout: ChartLayout; box: ChartBox; index: number }) {
  const { plot, volume, marks, bodyWidth: w } = layout;
  const right = plot.left + plot.width;
  const foot = volume.top + volume.height;
  const mark = marks[index];
  // The cursor's two labels: the close on the price axis, the time on the time axis. Labels of the axes under them make way.
  const own = cursorLabels(layout, index, box.width);
  const timeLeft = Math.round(own.time.left);

  return (
    <svg className={styles.svg} width={box.width} height={box.height} viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden="true" focusable="false">
      {layout.priceTicks.map((tick) => (
        <g key={tick.value}>
          <line className={styles.grid} x1={plot.left} x2={right} y1={snap(tick.y)} y2={snap(tick.y)} />
          {!own.hiddenPrices.includes(tick.value) && (
            <text className={styles.axis} x={right + PAD} y={tick.y} dy="0.34em">
              {tick.label}
            </text>
          )}
        </g>
      ))}
      <line className={styles.base} x1={plot.left} x2={right} y1={foot + 0.5} y2={foot + 0.5} />
      {layout.timeTicks.map((tick) => (
        <g key={tick.time}>
          <line className={styles.base} x1={snap(tick.x)} x2={snap(tick.x)} y1={foot + 1} y2={foot + 5} />
          {!own.hiddenTimes.includes(tick.time) && (
            <text className={styles.axis} x={tick.x} y={foot + 17} textAnchor={tick.anchor}>
              {tick.label}
            </text>
          )}
        </g>
      ))}

      <g className={styles.cursor}>
        <line className={styles.hair} x1={mark.x} x2={mark.x} y1={plot.top} y2={foot} />
        <line className={styles.level} x1={plot.left} x2={right} y1={snap(own.y)} y2={snap(own.y)} />
      </g>

      {marks.map((m, i) => (
        <rect
          key={layout.candles[i][0]}
          className={styles.volume}
          data-on={i === index ? "" : undefined}
          style={{ "--i": i } as CSSProperties}
          x={m.x - w / 2}
          y={Math.round(m.volumeTop)}
          width={w}
          height={Math.max(0, foot - Math.round(m.volumeTop))}
        />
      ))}

      {marks.map((m, i) => {
        const top = Math.round(m.bodyTop);
        const tall = Math.max(1, Math.round(m.bodyTop + m.bodyHeight) - top);
        // A body too small to show its inside is drawn solid, whichever way the candle went.
        const hollow = m.rising && w >= 3 && tall >= 3;
        return (
          <g key={layout.candles[i][0]} className={styles.candle} style={{ "--i": i } as CSSProperties}>
            <line className={styles.wick} x1={m.x} x2={m.x} y1={Math.round(m.wickTop)} y2={Math.round(m.wickBottom)} />
            {hollow ? (
              <rect className={styles.hollow} x={m.x - w / 2 + 0.5} y={top + 0.5} width={w - 1} height={tall - 1} />
            ) : (
              <rect className={styles.filled} x={m.x - w / 2} y={top} width={w} height={tall} />
            )}
          </g>
        );
      })}

      <g className={styles.cursor}>
        <rect className={styles.chip} x={right} y={Math.round(own.y) - 9} width={box.width - right} height={19} />
        <text className={styles.chipText} x={right + PAD} y={own.y} dy="0.34em">
          {own.price}
        </text>
        <rect className={styles.chip} x={timeLeft} y={foot + 4} width={own.time.width} height={19} />
        <text className={styles.chipText} x={timeLeft + own.time.width / 2} y={foot + 17} textAnchor="middle">
          {own.time.text}
        </text>
      </g>
    </svg>
  );
}
