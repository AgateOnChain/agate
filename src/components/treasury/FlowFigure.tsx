"use client";

import Link from "@/components/Link";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./FlowFigure.module.css";

export type FlowTone = "ink" | "mid" | "pale" | "dotted";

export interface FlowLabel {
  label: string;
  amount: string;
  /** Third piece of the label: a share, or what the amount was measured against. */
  note?: string;
  /** Where the name leads, usually the address in the explorer. */
  href?: string;
}

export interface FlowPart extends FlowLabel {
  key: string;
  /** How many of the figure's lines end here. */
  lines: number;
  tone: FlowTone;
  /** Nothing is known past this point: the lines run on and fade out. */
  open?: boolean;
}

interface Props {
  /** Lines the whole bundle is drawn with. Each stands for the same share of the total. */
  lines: number;
  /** Where the value came from. */
  source: FlowLabel;
  /** The wallet it arrived in. */
  hub: FlowLabel;
  /** Where it went, first part on top. Only a first part can continue into `burn`. */
  parts: FlowPart[];
  /** A second stage: how many of the first part's lines moved on, and what became of them. */
  burn: (FlowLabel & { lines: number }) | null;
  /** Nothing has moved yet: the figure shows the route as dotted lines, and no value travels along it. */
  planned?: boolean;
}

interface Bar {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: FlowTone | "burn";
}

interface Placed extends FlowLabel {
  key: string;
  left: number;
  /** Distance from the top of the figure, or from its bottom when the label has to grow upward. */
  top?: number;
  bottom?: number;
  width: number;
  /** Order in which the picture reaches this label while it is drawn. */
  step: number;
}

interface Layout {
  mode: "wide" | "narrow";
  width: number;
  height: number;
  lines: { d: string; tone: FlowTone }[];
  /** Lines of an open part, running on from where it ends. They fade out along `fade`. */
  openLines: string[];
  fade: { x1: number; y1: number; x2: number; y2: number } | null;
  burnLines: string[];
  bars: Bar[];
  leaders: { key: string; x1: number; x2: number; y: number }[];
  labels: Placed[];
  beads: { d: string; burn: boolean; dur: number; begin: number }[];
}

const r = (n: number) => Math.round(n * 100) / 100;

/** Where every line, bar and label sits for a given width. Wide: a trunk running left to right with branches peeling off downward. Narrow: a bundle running down that thins out as parts are delivered. */
function layout(width: number, total: number, { source, hub, parts, burn }: Omit<Props, "lines" | "planned">): Layout {
  const groups = parts.filter((p) => p.lines > 0);
  const starts: number[] = [];
  let at = 0;
  for (const g of groups) {
    starts.push(at);
    at += g.lines;
  }
  const groupOf = (i: number) => {
    let g = 0;
    while (g < groups.length - 1 && i >= starts[g + 1]) g += 1;
    return g;
  };
  const burnCount = burn && groups.length && groups[0] === parts[0] ? Math.min(burn.lines, groups[0].lines) : 0;
  const out: Layout = { mode: width >= 720 ? "wide" : "narrow", width, height: 0, lines: [], openLines: [], fade: null, burnLines: [], bars: [], leaders: [], labels: [], beads: [] };
  const BAR = 3;

  if (out.mode === "wide") {
    const TOP = 84; // room for a label of three lines above the trunk
    const S = 5;
    const GAP = 76;
    const x0 = 0;
    const x1 = Math.round(width * 0.26);
    const x2 = Math.round(width * 0.55);
    const x3 = Math.round(width * 0.8);
    const c = (x2 - x1) * 0.5;
    const yIn = (i: number) => TOP + i * S + S / 2;
    const yOut = (i: number) => yIn(i) + groupOf(i) * GAP;
    const path = (i: number) => `M${x0} ${r(yIn(i))} H${x1} C${r(x1 + c)} ${r(yIn(i))} ${r(x2 - c)} ${r(yOut(i))} ${x2} ${r(yOut(i))}`;

    for (let i = 0; i < total; i++) out.lines.push({ d: path(i), tone: groups[groupOf(i)]?.tone ?? "ink" });
    for (let i = 0; i < burnCount; i++) out.burnLines.push(`M${x2} ${r(yOut(i))} H${x3}`);
    for (let i = 0; i < total; i++) if (groups[groupOf(i)]?.open) out.openLines.push(`M${x2} ${r(yOut(i))} H${width}`);
    if (out.openLines.length) out.fade = { x1: x2, y1: 0, x2: width, y2: 0 };

    out.bars.push({ key: "source", x: x0, y: TOP, w: BAR, h: total * S, tone: "ink" });
    out.bars.push({ key: "hub", x: x1 - BAR / 2, y: TOP, w: BAR, h: total * S, tone: "ink" });
    groups.forEach((g, gi) => {
      const y = TOP + starts[gi] * S + gi * GAP;
      out.bars.push({ key: g.key, x: x2 - BAR / 2, y, w: BAR, h: g.lines * S, tone: "ink" });
      const wide = gi === 0 && burnCount > 0 ? x3 - x2 - 24 : width - x2;
      out.labels.push({ ...g, key: g.key, left: x2, bottom: y - 12, width: wide, step: 2 });
    });
    out.labels.push({ ...source, key: "source", left: x0, bottom: TOP - 12, width: x1 - 24, step: 0 });
    out.labels.push({ ...hub, key: "hub", left: x1, bottom: TOP - 12, width: x2 - x1 - 24, step: 1 });
    if (burn && burnCount > 0) {
      out.bars.push({ key: "burn", x: x3 - BAR / 2, y: TOP, w: BAR, h: burnCount * S, tone: "burn" });
      out.labels.push({ ...burn, key: "burn", left: x3, bottom: TOP - 12, width: width - x3, step: 3 });
    }
    out.height = TOP + total * S + Math.max(0, groups.length - 1) * GAP + 20;
    // Labels sit on a line above their bar and grow upward, so a long one never runs into the drawing.
    for (const l of out.labels) l.bottom = out.height - l.bottom!;

    // One bead through the middle of every branch, and one on the burned stretch.
    groups.forEach((g, gi) => {
      const i = starts[gi] + Math.floor(g.lines / 2);
      out.beads.push({ d: path(i), burn: false, dur: 7.5 + gi * 0.9, begin: 1.6 + gi * 1.7 });
    });
    if (burnCount > 0) out.beads.push({ d: out.burnLines[Math.floor(burnCount / 2)], burn: true, dur: 3.4, begin: 3 });
  } else {
    const bundle = Math.max(120, Math.min(200, Math.round(width * 0.42)));
    const S = bundle / total;
    const STEP = 92;
    const y0 = 6;
    const y1 = y0 + STEP;
    const yEnd = (gi: number) => y1 + STEP * (groups.length - gi);
    const yBurn = yEnd(0) + STEP;
    const x = (i: number) => r(i * S + S / 2);
    const labelLeft = bundle + 20;
    const label = (y: number) => ({ left: labelLeft, top: y - 9, width: Math.max(0, width - labelLeft) });

    for (let i = 0; i < total; i++) out.lines.push({ d: `M${x(i)} ${y0} V${y1} V${yEnd(groupOf(i))}`, tone: groups[groupOf(i)]?.tone ?? "ink" });
    for (let i = 0; i < burnCount; i++) out.burnLines.push(`M${x(i)} ${yEnd(0)} V${yBurn}`);
    // Only the last part to end can run on: anything above it would cross the parts below.
    const opened = groups.length && groups[0].open && burnCount === 0;
    if (opened) {
      for (let i = 0; i < groups[0].lines; i++) out.openLines.push(`M${x(i)} ${yEnd(0)} V${yEnd(0) + STEP}`);
      out.fade = { x1: 0, y1: yEnd(0), x2: 0, y2: yEnd(0) + STEP };
    }

    out.bars.push({ key: "source", x: 0, y: y0, w: bundle, h: BAR, tone: "ink" });
    out.bars.push({ key: "hub", x: 0, y: y1, w: bundle, h: BAR, tone: "ink" });
    out.labels.push({ ...source, key: "source", ...label(y0), step: 0 });
    out.labels.push({ ...hub, key: "hub", ...label(y1), step: 1 });
    groups.forEach((g, gi) => {
      const y = yEnd(gi);
      const right = (starts[gi] + g.lines) * S;
      out.bars.push({ key: g.key, x: starts[gi] * S, y, w: g.lines * S, h: BAR, tone: "ink" });
      if (right < bundle - 1) out.leaders.push({ key: g.key, x1: right + 5, x2: bundle + 12, y: y + BAR / 2 });
      out.labels.push({ ...g, key: g.key, ...label(y), step: 2 + (groups.length - 1 - gi) });
    });
    let bottom = groups.length ? yEnd(0) : y1;
    if (burn && burnCount > 0) {
      out.bars.push({ key: "burn", x: 0, y: yBurn, w: burnCount * S, h: BAR, tone: "burn" });
      out.leaders.push({ key: "burn", x1: burnCount * S + 5, x2: bundle + 12, y: yBurn + BAR / 2 });
      out.labels.push({ ...burn, key: "burn", ...label(yBurn), step: 2 + groups.length });
      bottom = yBurn;
    }
    out.height = bottom + (opened ? STEP + 12 : 76);

    groups.forEach((g, gi) => {
      const i = starts[gi] + Math.floor(g.lines / 2);
      out.beads.push({ d: `M${x(i)} ${y0} V${yEnd(gi)}`, burn: false, dur: 4.5 + (groups.length - gi) * 1.4, begin: 1.6 + gi * 1.7 });
    });
    if (burnCount > 0) out.beads.push({ d: out.burnLines[Math.floor(burnCount / 2)], burn: true, dur: 3, begin: 3 });
  }
  return out;
}

/**
 * Where the claimed SOL went, as a bundle of lines.
 *
 * Every line stands for the same share of the total, so the picture can be counted as well as read.
 * The labels are ordinary text laid over the drawing, and they are the accessible content.
 */
export function FlowFigure({ lines: total, source, hub, parts, burn, planned }: Props) {
  const fadeId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  const [seen, setSeen] = useState(false);
  const [still, setStill] = useState(true);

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
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setStill(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // The drawing starts when the figure comes into view, and its beads rest while it is out of view.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.2) setSeen(true);
        const node = svg.current;
        if (!node || typeof node.pauseAnimations !== "function") return;
        if (entry.isIntersecting) node.unpauseAnimations();
        else node.pauseAnimations();
      },
      { threshold: [0, 0.2] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const view = useMemo(() => (width > 0 ? layout(width, total, { source, hub, parts, burn }) : null), [width, total, source, hub, parts, burn]);

  return (
    <div ref={wrap} className={styles.figure} data-mode={view?.mode ?? "wide"} data-seen={seen || undefined} data-planned={planned || undefined} data-ready={view ? "" : undefined} style={view ? { height: view.height } : undefined}>
      {view && (
        <>
          <svg ref={svg} width={view.width} height={view.height} viewBox={`0 0 ${view.width} ${view.height}`} aria-hidden="true" focusable="false">
            <g className={styles.lines} fill="none">
              {view.lines.map((line, i) => (
                <path
                  key={i}
                  d={line.d}
                  pathLength={line.tone === "dotted" ? undefined : 1}
                  className={styles[line.tone]}
                  style={{ "--i": i, d: `path("${line.d}")` } as React.CSSProperties}
                />
              ))}
            </g>
            {view.fade && (
              <>
                <defs>
                  <linearGradient id={fadeId} gradientUnits="userSpaceOnUse" x1={view.fade.x1} y1={view.fade.y1} x2={view.fade.x2} y2={view.fade.y2}>
                    <stop offset="0" stopColor="currentColor" stopOpacity="1" />
                    <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <g className={styles.openLines} fill="none" stroke={`url(#${fadeId})`}>
                  {view.openLines.map((d, i) => (
                    <path key={i} d={d} style={{ "--i": i } as React.CSSProperties} />
                  ))}
                </g>
              </>
            )}
            <g className={styles.burnLines} fill="none">
              {view.burnLines.map((d, i) => (
                <path key={i} d={d} pathLength={planned ? undefined : 1} style={{ "--i": i, d: `path("${d}")` } as React.CSSProperties} />
              ))}
            </g>
            <g className={styles.leaders}>
              {view.leaders.map((l) => (
                <line key={l.key} x1={l.x1} x2={l.x2} y1={l.y} y2={l.y} />
              ))}
            </g>
            <g className={styles.bars}>
              {view.bars.map((b) => (
                <rect key={b.key} x={b.x} y={b.y} width={b.w} height={b.h} className={b.tone === "burn" ? styles.burnBar : undefined} />
              ))}
            </g>
            {!still && !planned && (
              <g className={styles.beads}>
                {view.beads.map((b, i) => (
                  <circle key={`${view.mode}-${i}-${b.d}`} r={b.burn ? 2.6 : 2.8} className={b.burn ? styles.burnBead : undefined} opacity={0}>
                    <animateMotion dur={`${b.dur}s`} begin={`${b.begin}s`} repeatCount="indefinite" path={b.d} calcMode="linear" />
                    <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.06;0.9;1" dur={`${b.dur}s`} begin={`${b.begin}s`} repeatCount="indefinite" />
                  </circle>
                ))}
              </g>
            )}
          </svg>
          <ul className={styles.labels}>
            {view.labels.map((l) => (
              <li key={l.key} style={{ left: l.left, top: l.top, bottom: l.bottom, width: l.width, "--step": l.step } as React.CSSProperties} className={l.key === "burn" ? styles.burnLabel : undefined}>
                {l.href ? (
                  <Link href={l.href} className={styles.name}>
                    {l.label}
                  </Link>
                ) : (
                  <span className={styles.name}>{l.label}</span>
                )}
                <span className={styles.detail}>
                  <span className="num">{l.amount}</span>
                  {l.note && <span className={`num ${styles.note}`}>{l.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
