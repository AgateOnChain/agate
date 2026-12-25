"use client";

import Link from "@/components/Link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { STONE_COLOURS } from "@/lib/agate/palette";
import { EMBLEM_BANDS, EMBLEM_SHAPE, bandPoints, seedOf, smoothPath, stoneShape, type StoneShape } from "@/lib/agate/shape";
import type { RootEdge, RootFigureData, RootNode } from "@/lib/home/recorded";
import { txHref } from "@/lib/look";
import { shortAddress } from "@/lib/solana/format";
import styles from "./RootFigure.module.css";

/*
 * A reading of one wallet, drawn the way the Roots explorer draws it: the wallet as
 * a cut stone, its counterparties around it, a root for every pair that exchanged
 * value. The figure grows from the wallet outward, then follows one counterparty a
 * step further, which is the explorer's own way of working.
 *
 * It draws either a recording of real wallets or the illustration that explains a
 * reading, and says on the page which of the two it is.
 *
 * The drawing is decoration for a sighted reader. The labels, the read-out under
 * it and the list view carry the same information as text.
 */

type Cubic = readonly [number, number, number, number, number, number, number, number];

const r1 = (n: number) => Math.round(n * 10) / 10;

function at(c: Cubic, t: number): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
}

function tangent(c: Cubic, t: number): [number, number] {
  const u = 1 - t;
  const x = 3 * u * u * (c[2] - c[0]) + 6 * u * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]);
  const y = 3 * u * u * (c[3] - c[1]) + 6 * u * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]);
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** Outline of a root that has grown the share `p` of its way: wide where it starts, fine at its end, pointed while it grows. */
function taper(c: Cubic, p: number, w0: number, w1: number, samples: number): string {
  if (p <= 0.004) return "";
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = (p * i) / samples;
    const [x, y] = at(c, t);
    const [tx, ty] = tangent(c, t);
    const h = (w0 + (w1 - w0) * t) / 2;
    left.push(`${r1(x - ty * h)} ${r1(y + tx * h)}`);
    right.push(`${r1(x + ty * h)} ${r1(y - tx * h)}`);
  }
  let tip = "";
  if (p < 1) {
    const [x, y] = at(c, p);
    const [tx, ty] = tangent(c, p);
    const h = w0 + (w1 - w0) * p;
    tip = ` L${r1(x + tx * h * 1.6)} ${r1(y + ty * h * 1.6)}`;
  }
  return `M${left.join(" L")}${tip} L${right.reverse().join(" L")} Z`;
}

const line = (c: Cubic) => `M${r1(c[0])} ${r1(c[1])} C${r1(c[2])} ${r1(c[3])} ${r1(c[4])} ${r1(c[5])} ${r1(c[6])} ${r1(c[7])}`;

/** A root as thick as the square root of its transfers, so one busy pair does not drown the rest. */
const girth = (transfers: number) => 1.1 + Math.sqrt(transfers) * 0.74;

function stone(shape: StoneShape, radius: number): { plate: string; bands: string[] } {
  const outline = (t: number) => smoothPath(bandPoints(shape, t, 0, 0, radius, 40));
  return { plate: outline(1), bands: EMBLEM_BANDS.map((b) => outline(b.outer) + (b.inner > 0 ? outline(b.inner) : "")) };
}

// --- layout --------------------------------------------------------------

/** Where a label sits against its node. "under" is below and left-aligned, for a group. */
type LabelPlace = "left" | "right" | "below" | "above" | "aboveLeft" | "under";

interface PNode extends RootNode {
  x: number;
  y: number;
  /** Half the size of the glyph, for keeping the label clear of it. */
  r: number;
  label: { place: LabelPlace; style: React.CSSProperties };
  /** For a group: where its fine roots end. */
  ends?: { key: string; x: number; y: number }[];
}

interface Strand {
  key: string;
  edge: string;
  curve: Cubic;
  w0: number;
  w1: number;
  samples: number;
  level: 1 | 2;
  /** Milliseconds after its level starts growing. */
  delay: number;
  dur: number;
  /** What appears when the strand arrives: a node id or the key of one fine-root end. */
  tip: string;
}

interface PEdge extends RootEdge {
  hit: string;
  curve: Cubic;
  /** True when value moves the way the root grows, away from the starting wallet. */
  outward: boolean;
  /** The node on the far side from the starting wallet. */
  child: string;
}

interface Plan {
  wide: boolean;
  width: number;
  height: number;
  nodes: PNode[];
  edges: PEdge[];
  strands: Strand[];
}

const WIDE_FROM = 760;
const PAIR_GAP = 4.5;

function place(width: number, data: RootFigureData): Plan {
  const wide = width >= WIDE_FROM;
  const core = data.nodes.find((n) => n.level === 0)!;
  const first = data.nodes.filter((n) => n.level === 1);
  const followed = first.find((n) => n.followed);
  const right = [...(followed ? [followed] : []), ...first.filter((n) => n.side === 1 && n !== followed)];
  const left = first.filter((n) => n.side === -1);
  const second = data.nodes.filter((n) => n.level === 2);
  const singles = second.filter((n) => n.kind !== "group");
  const groups = second.filter((n) => n.kind === "group");

  const at_ = new Map<string, { x: number; y: number }>();
  const labels = new Map<string, PNode["label"]>();
  const ends = new Map<string, { x: number; y: number }[]>();
  const branch = new Map<string, { x: number; y: number }>();
  let height = 0;

  const radius = (n: RootNode) => (n.kind === "core" ? 29 : n.followed ? 14 : n.kind === "group" ? 0 : 6.5);
  const label = (n: RootNode, where: LabelPlace, x: number, y: number, w: number) => {
    const gap = radius(n) + 9;
    const style: React.CSSProperties =
      where === "left"
        ? { right: width - (x - gap), top: y, width: w }
        : where === "right"
          ? { left: x + gap, top: y, width: w }
          : where === "below"
            ? { left: x - w / 2, top: y + gap, width: w }
            : where === "above"
              ? { left: x - w / 2, top: y - gap, width: w }
              : { right: width - (x + 10), top: y - gap, width: w };
    labels.set(n.id, { place: where, style });
  };

  if (wide) {
    const X = { src: Math.max(150, width * 0.17), core: width * 0.37, d1: width * 0.58, d2: width * 0.8 };
    const ROW = 66;
    const TOP = 40;
    const fy = TOP + (Math.max(1, singles.length) * ROW) / 2;

    right.forEach((n, i) => {
      const y = i === 0 ? fy : fy + 150 + (i - 1) * 92;
      at_.set(n.id, { x: X.d1, y });
      if (n.followed) label(n, "aboveLeft", X.d1, y, Math.min(230, X.d1 - X.core - 40));
      else label(n, "below", X.d1, y, 170);
      height = Math.max(height, y + 64);
    });
    const coreY = right.length > 1 ? (at_.get(right[0].id)!.y + at_.get(right[right.length - 1].id)!.y) / 2 : fy + 60;
    at_.set(core.id, { x: X.core, y: coreY });
    label(core, "below", X.core, coreY, 190);
    height = Math.max(height, coreY + 96);

    left.forEach((n, i) => {
      const y = coreY + (i - (left.length - 1) / 2) * 104;
      at_.set(n.id, { x: X.src, y });
      label(n, "left", X.src, y, X.src - 22);
      height = Math.max(height, y + 40);
    });

    singles.forEach((n, i) => {
      const y = TOP + ROW / 2 + i * ROW;
      at_.set(n.id, { x: X.d2, y });
      label(n, "right", X.d2, y, width - X.d2 - 20);
      height = Math.max(height, y + 40);
    });

    groups.forEach((n, gi) => {
      const b = { x: X.d1 + (X.d2 - X.d1) * 0.62, y: TOP + singles.length * ROW + 84 + gi * 176 };
      const count = n.members ?? 8;
      const tips = Array.from({ length: count }, (_, i) => {
        const angle = ((-40 + (90 * i) / Math.max(1, count - 1)) * Math.PI) / 180;
        const reach = 52 + 46 * ((i * 0.618034) % 1);
        return { x: b.x + Math.cos(angle) * reach, y: b.y + Math.sin(angle) * reach };
      });
      branch.set(n.id, b);
      ends.set(n.id, tips);
      at_.set(n.id, b);
      const low = Math.max(...tips.map((t) => t.y));
      labels.set(n.id, { place: "under", style: { left: b.x - 6, top: low + 14, width: Math.min(230, width - b.x) } });
      height = Math.max(height, low + 64);
    });
  } else {
    const SRC_Y = 78;
    const CORE_Y = 200;
    const L1_Y = 346;
    at_.set(core.id, { x: width * 0.5, y: CORE_Y });
    labels.set(core.id, { place: "right", style: { left: width * 0.5 + 38, top: CORE_Y, width: width * 0.5 - 40 } });

    left.forEach((n, i) => {
      const x = width * (left.length === 1 ? 0.5 : 0.24 + (0.52 * i) / (left.length - 1));
      at_.set(n.id, { x, y: SRC_Y });
      label(n, "above", x, SRC_Y, Math.min(170, width * 0.46));
    });

    const fx = width * 0.24;
    right.forEach((n, i) => {
      const x = i === 0 ? fx : width * (right.length === 2 ? 0.8 : 0.62 + (0.28 * (i - 1)) / Math.max(1, right.length - 2));
      at_.set(n.id, { x, y: L1_Y });
      if (n.followed) label(n, "right", x, L1_Y, Math.max(90, width * 0.36 - 20));
      else label(n, "below", x, L1_Y, Math.min(130, width * 0.36));
    });
    height = L1_Y + 70;

    const ROW = 70;
    singles.forEach((n, i) => {
      const x = width * 0.52;
      const y = L1_Y + 76 + i * ROW;
      at_.set(n.id, { x, y });
      label(n, "right", x, y, width - x - 18);
      height = Math.max(height, y + 44);
    });

    groups.forEach((n, gi) => {
      const b = { x: fx, y: L1_Y + 76 + singles.length * ROW + 30 + gi * 190 };
      const count = n.members ?? 8;
      const tips = Array.from({ length: count }, (_, i) => {
        const angle = ((20 + (140 * i) / Math.max(1, count - 1)) * Math.PI) / 180;
        const reach = 40 + 42 * ((i * 0.618034) % 1);
        return { x: b.x + Math.cos(angle) * reach, y: b.y + Math.sin(angle) * reach };
      });
      branch.set(n.id, b);
      ends.set(n.id, tips);
      at_.set(n.id, b);
      const low = Math.max(...tips.map((t) => t.y));
      labels.set(n.id, { place: "under", style: { left: 0, top: low + 14, width: Math.min(260, width) } });
      height = Math.max(height, low + 66);
    });
  }

  const nodes: PNode[] = data.nodes.map((n) => {
    const p = at_.get(n.id)!;
    return { ...n, x: p.x, y: p.y, r: radius(n), label: labels.get(n.id)!, ends: ends.get(n.id)?.map((e, i) => ({ key: `${n.id}#${i}`, ...e })) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const edges: PEdge[] = [];
  const strands: Strand[] = [];
  const order = { 1: 0, 2: 0 };
  const bundled = (e: RootEdge) => Number(byId.get(e.to)?.kind === "group" || byId.get(e.from)?.kind === "group");
  // Roots grow level by level, single counterparties before bundles. The arrow keys follow the same order.
  const sequence = [...data.edges].sort((a, b) => a.level - b.level || bundled(a) - bundled(b));
  for (const e of sequence) {
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    const outward = b.parent === a.id;
    const parent = outward ? a : b;
    const child = outward ? b : a;
    const twoWay = data.edges.some((o) => o.from === e.to && o.to === e.from);
    // Two roots of one pair run side by side: the one leaving the starting wallet first, the one coming back second.
    const shift = twoWay ? (outward ? -PAIR_GAP : PAIR_GAP) : 0;
    const [x0, y0, x1, y1] = [parent.x, parent.y, child.x, child.y];
    const dx = x1 - x0;
    const dy = y1 - y0;
    let curve: Cubic;
    if (wide) curve = [x0, y0 + shift, x0 + dx * 0.5, y0 + shift, x1 - dx * 0.5, y1 + shift, x1, y1 + shift];
    else if (child.kind === "group") curve = [x0 + shift, y0, x0 + shift, y0 + dy / 3, x1 + shift, y0 + (2 * dy) / 3, x1 + shift, y1];
    else if (child.level === 2) curve = [x0 + shift, y0, x0 + shift, y0 + dy * 0.86 + shift, x0 + dx * 0.34, y1 + shift, x1, y1 + shift];
    else curve = [x0 + shift, y0, x0 + shift, y0 + dy * 0.5, x1 + shift, y1 - dy * 0.5, x1 + shift, y1];

    const w0 = girth(e.transfers);
    const i = order[e.level]++;
    edges.push({ ...e, hit: line(curve), curve, outward, child: child.id });
    strands.push({ key: e.id, edge: e.id, curve, w0, w1: Math.max(1.1, w0 * 0.42), samples: 24, level: e.level, delay: i * 90, dur: 900, tip: child.id });

    // A group ends in one fine root per address.
    child.ends?.forEach((tip, k) => {
      const [tx, ty] = tangent(curve, 1);
      const reach = Math.hypot(tip.x - x1, tip.y - y1);
      const fine: Cubic = [x1, y1, x1 + tx * reach * 0.42, y1 + ty * reach * 0.42, tip.x - (tip.x - x1) * 0.3, tip.y - (tip.y - y1) * 0.3, tip.x, tip.y];
      strands.push({ key: tip.key, edge: e.id, curve: fine, w0: 1.5, w1: 0.8, samples: 10, level: e.level, delay: i * 90 + 760 + k * 26, dur: 520, tip: tip.key });
    });
  }

  // Room for the legend under the drawing.
  return { wide, width, height: Math.ceil(height) + 34, nodes, edges, strands };
}

// --- motion --------------------------------------------------------------

interface Motion {
  p: number;
  from: number;
  to: number;
  t0: number;
  dur: number;
  drawn: number;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const REDUCED = "(prefers-reduced-motion: reduce)";
const watchMotion = (changed: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

interface Props {
  data: RootFigureData;
  /** When the reading was made, already formatted. Not needed for the illustration. */
  recorded?: string;
}

export function RootFigure({ data, recorded }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [seen, setSeen] = useState(false);
  const [auto, setAuto] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [hot, setHot] = useState(false);
  const [view, setView] = useState<"network" | "list">("network");
  const still = useSyncExternalStore(
    watchMotion,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );

  const followed = data.nodes.find((n) => n.followed);
  // Without motion the whole picture is there at once. Otherwise it follows a step further once the first roots have grown.
  const following = Boolean(followed) && (choice ?? (still || auto));
  const grown = seen || still;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plan = useMemo(() => (width > 0 ? place(width, data) : null), [width, data]);

  const paths = useRef(new Map<string, SVGPathElement>());
  const beads = useRef(new Map<string, SVGCircleElement>());
  const motion = useRef(new Map<string, Motion>());
  const live = useRef({ plan: null as Plan | null, visible: false, still: false, raf: 0, dirty: true, shown: new Map<string, boolean>() });
  const wakeRef = useRef<() => void>(() => {});

  // One loop draws the growing roots and moves the beads. It rests while the figure is out of view.
  useEffect(() => {
    const state = live.current;
    const frame = (now: number) => {
      state.raf = 0;
      const current = state.plan;
      const root = wrap.current;
      if (!current || !root) return;
      let moving = false;
      const arrived = new Map<string, boolean>();
      for (const s of current.strands) {
        const m = motion.current.get(s.key);
        if (!m) continue;
        if (m.p !== m.to) {
          const t = m.dur <= 0 ? 1 : Math.max(0, Math.min(1, (now - m.t0) / m.dur));
          m.p = t >= 1 ? m.to : m.from + (m.to - m.from) * ease(t);
          moving = moving || m.p !== m.to;
        }
        if (state.dirty || m.drawn !== m.p) {
          paths.current.get(s.key)?.setAttribute("d", taper(s.curve, m.p, s.w0, s.w1, s.samples));
          m.drawn = m.p;
        }
        arrived.set(s.tip, (arrived.get(s.tip) ?? false) || m.p > 0.9);
      }
      for (const [key, on] of arrived) {
        if (state.shown.get(key) === on && !state.dirty) continue;
        state.shown.set(key, on);
        for (const el of root.querySelectorAll(`[data-tip="${CSS.escape(key)}"]`)) el.toggleAttribute("data-on", on);
      }
      state.dirty = false;

      const flowing = !state.still && state.visible;
      for (let i = 0; i < current.edges.length; i++) {
        const e = current.edges[i];
        const bead = beads.current.get(e.id);
        if (!bead) continue;
        const m = motion.current.get(e.id);
        if (!flowing || !m || m.p < 1) {
          bead.setAttribute("opacity", "0");
          continue;
        }
        const period = 5200 + (i % 4) * 900;
        const phase = ((now + i * 1370) % period) / period;
        const travel = Math.min(1, phase / 0.72);
        const [x, y] = at(e.curve, e.outward ? travel : 1 - travel);
        bead.setAttribute("cx", String(r1(x)));
        bead.setAttribute("cy", String(r1(y)));
        bead.setAttribute("opacity", phase > 0.72 ? "0" : String(Math.min(1, travel / 0.08, (1 - travel) / 0.08)));
      }
      if (state.visible && !document.hidden && (moving || flowing)) state.raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (!state.raf) state.raf = requestAnimationFrame(frame);
    };
    wakeRef.current = wake;

    const el = wrap.current;
    const io = el
      ? new IntersectionObserver(
          ([entry]) => {
            state.visible = entry.isIntersecting;
            if (entry.isIntersecting && entry.intersectionRatio >= 0.25) setSeen(true);
            wake();
          },
          { threshold: [0, 0.25] },
        )
      : null;
    if (el) io!.observe(el);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
      io?.disconnect();
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  // Where every strand should be, given what has been seen and what is being followed.
  useLayoutEffect(() => {
    const state = live.current;
    state.plan = view === "network" ? plan : null;
    state.still = still;
    state.dirty = true;
    state.shown.clear();
    if (!plan) return;
    const now = performance.now();
    const start = { 1: 120, 2: 60 };
    for (const s of plan.strands) {
      const want = grown && (s.level === 1 || following) ? 1 : 0;
      const m = motion.current.get(s.key) ?? { p: 0, from: 0, to: 0, t0: 0, dur: 0, drawn: -1 };
      if (m.to !== want) {
        m.from = m.p;
        m.to = want;
        m.t0 = now + (still ? 0 : want ? start[s.level] + s.delay : 0);
        m.dur = still ? 0 : want ? s.dur : 300;
      }
      motion.current.set(s.key, m);
    }
    wakeRef.current();
  }, [plan, grown, following, still, view]);

  // Once the first roots are there, follow the busiest counterparty a step further, unless the reader has chosen already.
  useEffect(() => {
    if (!seen || still || auto || choice !== null) return;
    const timer = setTimeout(() => setAuto(true), 1900);
    return () => clearTimeout(timer);
  }, [seen, still, auto, choice]);

  const shown = useMemo(() => (plan?.edges ?? data.edges).filter((e) => e.level === 1 || following), [plan, data.edges, following]);
  const active = shown.find((e) => e.id === picked) ?? shown[0];
  const nodeOf = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);

  const move = (e: React.KeyboardEvent<SVGGElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "Home" ? -Infinity : e.key === "End" ? Infinity : 0;
    if (!step || !active) return;
    e.preventDefault();
    const next = shown[Math.max(0, Math.min(shown.length - 1, shown.indexOf(active) + step))];
    setPicked(next.id);
    e.currentTarget.querySelector<SVGPathElement>(`[data-edge="${CSS.escape(next.id)}"]`)?.focus();
  };

  const edgeToward = (node: string) => shown.find((e) => e.to === node || e.from === node)?.id ?? null;
  const name = (id: string) => nodeOf.get(id)!;
  const followLabel = followed ? `Follow outgoing transfers of the ${followed.title}` : "";

  return (
    <div>
      <div className={styles.bar}>
        <p className={styles.source}>
          {data.illustration
            ? "An illustration, not real data."
            : `A recording of Solana mainnet from ${recorded}: ${data.addresses} addresses, ${data.transfers.toLocaleString("en-US")} transfers${data.burns ? ` and ${data.burns} burns` : ""}.`}
        </p>
        <div className={styles.controls}>
          {followed && (
            <button type="button" className={styles.toggle} aria-pressed={following} aria-label={followLabel} onClick={() => setChoice(!following)}>
              <i aria-hidden="true" />
              Follow outgoing transfers
            </button>
          )}
          <div className={styles.segment} role="group" aria-label="How to show the connections">
            <button type="button" aria-pressed={view === "network"} onClick={() => setView("network")}>
              Network
            </button>
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
              List
            </button>
          </div>
        </div>
      </div>

      <div className={view === "network" ? `ground ${styles.panel}` : undefined}>
        <div
          ref={wrap}
          className={styles.stage}
          data-view={view}
          data-ready={plan ? "" : undefined}
          data-hot={hot || undefined}
          data-mode={plan?.wide === false ? "narrow" : "wide"}
          style={plan && view === "network" ? { height: plan.height } : undefined}
        >
          {plan && view === "network" && (
            <>
              <svg width={plan.width} height={plan.height} viewBox={`0 0 ${plan.width} ${plan.height}`} focusable="false">
                <g aria-hidden="true">
                  {plan.strands.map((s) => {
                    const edge = plan.edges.find((e) => e.id === s.edge)!;
                    return (
                      <path
                        key={s.key}
                        ref={(el) => {
                          if (el) paths.current.set(s.key, el);
                          else paths.current.delete(s.key);
                        }}
                        className={[styles.root, edge.id === active?.id ? styles.activeRoot : ""].join(" ")}
                        data-way={edge.burn ? "burn" : name(edge.to).kind === "core" ? "in" : name(edge.from).kind === "core" ? "out" : undefined}
                      />
                    );
                  })}
                </g>
                <g aria-hidden="true" className={styles.beads}>
                  {plan.edges.map((e) => (
                    <circle
                      key={e.id}
                      ref={(el) => {
                        if (el) beads.current.set(e.id, el);
                        else beads.current.delete(e.id);
                      }}
                      r={2.2}
                      opacity={0}
                    />
                  ))}
                </g>
                <g aria-hidden="true">
                  {plan.nodes.map((n) => (
                    <Glyph key={n.id} node={n} following={following} grown={grown} />
                  ))}
                </g>
                <g role="group" aria-label="Connections. Use the arrow keys to move between them." onKeyDown={move} className={styles.hits}>
                  {plan.edges.map((e) => {
                    const on = e.level === 1 || following;
                    return (
                      <path
                        key={e.id}
                        d={e.hit}
                        data-edge={e.id}
                        role="button"
                        tabIndex={on && e.id === active?.id ? 0 : -1}
                        aria-hidden={on ? undefined : true}
                        aria-pressed={e.id === active?.id}
                        aria-label={`From ${name(e.from).title} to ${name(e.to).title}: ${e.explain ?? e.moved.join(", ")}`}
                        style={on ? undefined : { pointerEvents: "none" }}
                        onMouseEnter={() => {
                          setPicked(e.id);
                          setHot(true);
                        }}
                        onMouseLeave={() => setHot(false)}
                        onFocus={() => {
                          setPicked(e.id);
                          setHot(true);
                        }}
                        onBlur={() => setHot(false)}
                        onClick={() => setPicked(e.id)}
                      />
                    );
                  })}
                </g>
              </svg>
              <ul className={styles.labels}>
                {plan.nodes.map((n) => {
                  const edge = edgeToward(n.id);
                  return (
                    <li
                      key={n.id}
                      data-tip={n.id}
                      data-on={n.kind === "core" && grown ? "" : undefined}
                      data-place={n.label.place}
                      style={n.label.style}
                      onMouseEnter={edge && n.kind !== "core" ? () => setPicked(edge) : undefined}
                    >
                      {n.href ? (
                        <Link href={n.href} className={styles.name} tabIndex={n.level === 2 && !following ? -1 : undefined}>
                          {n.title}
                        </Link>
                      ) : (
                        <span className={styles.name}>{n.title}</span>
                      )}
                      <span className={`num ${styles.sub}`}>{n.sub}</span>
                    </li>
                  );
                })}
              </ul>
              <ul className={styles.legend} aria-hidden="true">
                <li>
                  <i className={styles.way} data-way="in" />
                  Arrived
                </li>
                <li>
                  <i className={styles.way} data-way="out" />
                  Left
                </li>
                <li>
                  <i className={styles.dot} />
                  Wallet
                </li>
                <li>
                  <i className={styles.square} />
                  Held by a program
                </li>
                <li>
                  <i className={`${styles.dot} ${styles.burnDot}`} />
                  Burned
                </li>
              </ul>
            </>
          )}
          {view === "list" && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col">{data.illustration ? "What the root shows" : "Moved"}</th>
                  {!data.illustration && <th scope="col">Latest transfer</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id}>
                    <td data-label="From">
                      <Party node={name(e.from)} />
                    </td>
                    <td data-label="To">
                      <Party node={name(e.to)} />
                    </td>
                    {data.illustration ? (
                      <td data-label="Shows">
                        <span>{e.explain}</span>
                      </td>
                    ) : (
                      <>
                        <td data-label="Moved" className="num">
                          {e.moved.map((m) => (
                            <span key={m}>{m}</span>
                          ))}
                        </td>
                        <td data-label="Latest transfer">{e.latest && <Latest latest={e.latest} />}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {view === "network" && active && (
        <dl className={styles.readout} aria-live="polite">
          <div>
            <dt>From</dt>
            <dd>
              <Party node={name(active.from)} note />
            </dd>
          </div>
          <div>
            <dt>To</dt>
            <dd>
              <Party node={name(active.to)} note />
            </dd>
          </div>
          {data.illustration ? (
            <>
              <div>
                <dt>What this root shows</dt>
                <dd className={active.burn ? styles.burnText : undefined}>{active.explain}</dd>
              </div>
              <div>
                <dt>In a real reading</dt>
                <dd>
                  <small>The exact amount for each asset, the number of transfers, and the latest one with its signature.</small>
                </dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>Moved</dt>
                <dd className={`num ${active.burn ? styles.burnText : ""}`}>
                  {active.moved.map((m) => (
                    <span key={m}>{m}</span>
                  ))}
                </dd>
              </div>
              <div>
                <dt>Latest transfer</dt>
                <dd>{active.latest && <Latest latest={active.latest} />}</dd>
              </div>
            </>
          )}
        </dl>
      )}
      <p className={styles.caption}>
        {view === "network" ? `Value moves from ${plan?.wide === false ? "top to bottom" : "left to right"}. Where two roots run side by side, value also came back. A wider root means more transfers. ` : ""}
        A root shows that value moved between two addresses. It does not show who controls them.
      </p>
    </div>
  );
}

function Party({ node, note }: { node: RootNode; note?: boolean }) {
  return (
    <>
      {node.href ? (
        <Link href={node.href} className="link">
          {node.title}
        </Link>
      ) : (
        <span>{node.title}</span>
      )}
      {note && <small>{node.note}</small>}
    </>
  );
}

function Latest({ latest }: { latest: { sig: string; time: string } }) {
  return (
    <>
      <span className="num">{latest.time}</span>
      <Link href={txHref(latest.sig)} className="link exact" title={latest.sig}>
        {shortAddress(latest.sig, 6, 4)}
      </Link>
    </>
  );
}

/** The bands of the drawn stones, from the rim inwards. */
const BAND_COLOURS = [STONE_COLOURS.pale[0], STONE_COLOURS.glow[3], STONE_COLOURS.pale[1]];

function Glyph({ node, following, grown }: { node: PNode; following: boolean; grown: boolean }) {
  const cut = useMemo(() => {
    if (node.kind === "core") return stone(EMBLEM_SHAPE, 29);
    if (node.followed) return stone(stoneShape(seedOf(node.id)), 14);
    return null;
  }, [node.kind, node.followed, node.id]);

  if (node.kind === "group") {
    return (
      <g className={styles.ends}>
        {node.ends?.map((e) => (
          <rect key={e.key} data-tip={e.key} x={r1(e.x - 2.5)} y={r1(e.y - 2.5)} width={5} height={5} />
        ))}
      </g>
    );
  }
  return (
    <g transform={`translate(${r1(node.x)} ${r1(node.y)})`}>
      <g data-tip={node.id} data-on={node.kind === "core" && grown ? "" : undefined} className={styles.glyph}>
        {node.kind === "core" && cut && (
          <>
            <path d={cut.plate} className={styles.plate} />
            {cut.bands.map((d, i) => (
              <path key={i} d={d} fillRule="evenodd" fill={BAND_COLOURS[i % BAND_COLOURS.length]} />
            ))}
          </>
        )}
        {node.kind === "wallet" && !node.followed && <circle r={6.5} className={styles.wallet} />}
        {node.followed && cut && (
          <>
            {/* An address that has been followed is drawn as a cut stone, as in the explorer. */}
            <circle r={6.5} className={styles.closed} data-shown={!following || undefined} />
            <g className={styles.opened} data-shown={following || undefined}>
              <path d={cut.plate} className={styles.plate} />
              {cut.bands.map((d, i) => (
                <path key={i} d={d} fillRule="evenodd" fill={BAND_COLOURS[i % BAND_COLOURS.length]} />
              ))}
            </g>
          </>
        )}
        {node.kind === "program" && <rect x={-5.5} y={-5.5} width={11} height={11} className={styles.program} />}
        {node.kind === "burned" && <circle r={6.5} className={styles.burned} />}
      </g>
    </g>
  );
}
