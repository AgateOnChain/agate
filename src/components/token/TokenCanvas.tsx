"use client";

import { useEffect, useRef, useState } from "react";
import { alpha, BRAND_COLOURS, TONES } from "@/lib/agate/palette";
import { bandPoints, seedOf, type StoneShape } from "@/lib/agate/shape";
import type { GEdge } from "@/lib/graph/model";
import { flowAt, flowDistance, flowPath, flowTangent, type Point } from "@/lib/token/flow";
import { firstFit, isCrowded, labelChoices, labelSpot, type Box } from "@/lib/token/labels";
import type { Placed, TokenLayoutOptions } from "@/lib/token/layout";
import type { Step, TokenNetwork, TokenNode } from "@/lib/token/network";
import { IconFit, IconMinus, IconPlus } from "../icons";
import styles from "../roots/RootsCanvas.module.css";

export type TokenSelection = { type: "node"; id: string } | { type: "edge"; id: string };

/** How the supply splits among the largest accounts, as shares between 0 and 1. */
export interface SupplySplit {
  /** In listed accounts that a program controls. */
  programHeld: number;
  /** In the other listed accounts. */
  wallets: number;
}

export interface ReplayState {
  /** Changes whenever the reader starts, pauses or moves the replay. */
  rev: number;
  /**
   * Null shows everything. While playing it is the playhead, counted in transfers.
   * While paused it is the index of the transfer the picture stands at, with every earlier one done.
   */
  at: number | null;
  playing: boolean;
}

interface Props {
  net: TokenNetwork;
  positions: Map<string, Placed>;
  options: TokenLayoutOptions;
  /** Outline of the token's stone. Every band of the map follows it. */
  shape: StoneShape;
  /** Total supply in base units. Addresses are sized by their share of it. */
  supply: bigint | null;
  /** Null until the largest accounts were read. */
  split: SupplySplit | null;
  describe: (node: TokenNode) => { title: string; sub: string };
  describeEdge: (edge: GEdge) => string;
  selection: TokenSelection | null;
  onSelect: (s: TokenSelection | null) => void;
  /** Open an address on its own page (double click, or E on the keyboard). */
  onOpen: (nodeId: string) => void;
  /** True while transactions are being read. */
  busy: boolean;
  /** Every drawn transfer, oldest first. */
  steps: Step[];
  replay: ReplayState;
  /** Reports where the replay stands, a few times a second. */
  onReplay: (at: number | null, playing: boolean) => void;
  label: string;
  /** Changing this value fits the whole map into view again. */
  fitKey?: number | string;
  /**
   * The map fits its frame and stays there: it has no zoom buttons, is neither dragged nor pinched,
   * and leaves the wheel to the page. Selecting an address or a line works as ever.
   */
  fixed?: boolean;
}

interface Camera {
  x: number;
  y: number;
  z: number;
}

interface Hit {
  id: string;
  x: number;
  y: number;
  r: number;
  box?: Box;
}

interface DrawnEdge {
  edge: GEdge;
  /** The line as points one step apart, always from the end nearer the core. */
  pts: Point[];
  /** True when the transfer runs from the start of the line to its end. */
  outward: boolean;
  color: string;
  w0: number;
  w1: number;
}

const T = TONES.paper;
const HELD = BRAND_COLOURS.find((c) => c.token === "--held")!.paper;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const touches = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** From this zoom up, labels carry their second line. */
const DETAIL = 0.8;
/** Below this zoom only the label of the address under the pointer is drawn. */
const READS = 0.46;
/** How long one transfer travels during a replay, in transfers. */
const FLIGHT = 1.5;
/** How long the ring at its destination lasts after it arrived, in transfers. */
const PULSE = 0.9;
/** How far outside a band the lines along it run, in units of the map. */
const LANE = 22;
/** The order in which the bands appear. */
const RING_ORDER = { core: 0, hub: 1, holder: 2, active: 3 } as const;

/** A token's network as one cut stone: the token at the core, addresses on its bands. */
export function TokenCanvas({ net, positions, options, shape, supply, split, describe, describeEdge, selection, onSelect, onOpen, busy, steps, replay, onReplay, label, fitKey, fixed = false }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [announce, setAnnounce] = useState("");

  // Everything the animation loop reads lives in one ref, so React renders never restart the loop.
  const live = useRef({ net, positions, options, shape, supply, split, describe, describeEdge, selection, onSelect, onOpen, busy, steps, onReplay, fixed });
  useEffect(() => {
    live.current = { net, positions, options, shape, supply, split, describe, describeEdge, selection, onSelect, onOpen, busy, steps, onReplay, fixed };
  });

  const state = useRef({
    cam: { x: 0, y: 0, z: 1 } as Camera,
    camFrom: null as Camera | null,
    camTo: null as Camera | null,
    camStart: 0,
    size: { w: 0, h: 0 },
    /** When each node starts to grow in. */
    born: new Map<string, number>(),
    /** When each band was first needed. */
    ringBorn: new Map<number, number>(),
    /** Where each node is drawn right now. Glides to its place when the map is laid out again. */
    shown: new Map<string, Point>(),
    /** The size each node is drawn at right now. Eases towards its real size as balances arrive. */
    radii: new Map<string, number>(),
    /** When the split of the supply arrived. */
    splitAt: 0,
    lastFrame: 0,
    moving: false,
    hover: null as TokenSelection | null,
    kbd: null as string | null,
    hits: [] as Hit[],
    edges: [] as DrawnEdge[],
    /** The line of each pair of addresses, kept until one of its ends moves. */
    flows: new Map<string, { ax: number; ay: number; bx: number; by: number; off: number; lane: number; points: Point[]; flipped: boolean }>(),
    visible: true,
    reduced: false,
    userMoved: false,
    fitted: false,
    lastReach: 0,
    raf: 0,
    wake: () => {},
    dirty: true,
    redraw() {
      this.dirty = true;
      this.wake();
    },
    font: "system-ui, sans-serif",
    /** Measured widths and shortened labels, so text is not measured again every frame. */
    widths: new Map<string, number>(),
    fitted_: new Map<string, string>(),
    // Replay.
    playhead: null as number | null,
    playing: false,
    reported: 0,
    /** Index of the first transfer along each line. */
    edgeFirst: new Map<string, number>(),
    /** Index of the first transfer each address took part in, and whether it sent it. */
    nodeFirst: new Map<string, { i: number; sender: boolean }>(),
  });

  // --- camera ---------------------------------------------------------------

  /** How far the map reaches from the core, in world units. */
  const reachOf = (): number => {
    let reach = live.current.options.core;
    for (const p of live.current.positions.values()) reach = Math.max(reach, Math.hypot(p.x, p.y));
    return reach + 14;
  };

  /** The camera that shows the whole map with room for the labels around it. */
  const cameraForAll = (): Camera | null => {
    const s = state.current;
    const { w, h } = s.size;
    if (w === 0 || h === 0) return null;
    const reach = reachOf();
    const lonely = live.current.positions.size <= 1;
    const padX = lonely ? 24 : w < 560 ? 58 : 118;
    const padTop = 40;
    const padBottom = 66;
    const z = lonely ? 1 : clamp(Math.min((w - padX * 2) / (reach * 2), (h - padTop - padBottom) / (reach * 2)), 0.2, 1.25);
    return { z, x: w / 2, y: padTop + (h - padTop - padBottom) / 2 };
  };

  const moveCamera = (target: Camera, animate: boolean) => {
    const s = state.current;
    if (animate && !s.reduced) {
      s.camFrom = { ...s.cam };
      s.camTo = target;
      s.camStart = performance.now();
    } else {
      s.cam = target;
      s.camTo = null;
    }
    s.userMoved = false;
    s.redraw();
  };

  const fitCamera = (animate: boolean) => {
    const target = cameraForAll();
    if (target) moveCamera(target, animate);
  };

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const s = state.current;
    const px = cx ?? s.size.w / 2;
    const py = cy ?? s.size.h / 2;
    const z = clamp(s.cam.z * factor, 0.2, 2.8);
    const k = z / s.cam.z;
    s.cam = { z, x: px - (px - s.cam.x) * k, y: py - (py - s.cam.y) * k };
    s.camTo = null;
    s.userMoved = true;
    s.redraw();
  };

  /** Moves the view only as far as it takes to bring one address into it. A fixed map shows them all. */
  const reveal = (id: string) => {
    const s = state.current;
    const p = live.current.positions.get(id);
    if (!p || s.size.w === 0 || live.current.fixed) return;
    const cam = s.camTo ?? s.cam;
    const sx = p.x * cam.z + cam.x;
    const sy = p.y * cam.z + cam.y;
    const mx = Math.min(110, s.size.w / 4);
    const dx = sx < mx ? mx - sx : sx > s.size.w - mx ? s.size.w - mx - sx : 0;
    const dy = sy < 44 ? 44 - sy : sy > s.size.h - 70 ? s.size.h - 70 - sy : 0;
    if (dx === 0 && dy === 0) return;
    moveCamera({ z: cam.z, x: cam.x + dx, y: cam.y + dy }, true);
    s.userMoved = true;
  };

  // --- react to data changes ------------------------------------------------

  useEffect(() => {
    const s = state.current;
    const now = performance.now();
    // New addresses grow in band by band from the core, each band clockwise from the top.
    const fresh: { id: string; ring: number; angle: number }[] = [];
    for (const [id, p] of positions) {
      if (s.born.has(id)) continue;
      fresh.push({ id, ring: RING_ORDER[p.ring], angle: (p.angle + Math.PI / 2 + Math.PI * 4) % (Math.PI * 2) });
    }
    for (const id of [...s.born.keys()]) if (!positions.has(id)) s.born.delete(id);
    fresh.sort((a, b) => a.ring - b.ring || a.angle - b.angle);
    const first = s.born.size === 0;
    fresh.forEach((n, i) => {
      const at = now + (first ? 140 : 0) + Math.min(i, 70) * 24;
      s.born.set(n.id, at);
      if (!s.ringBorn.has(n.ring)) s.ringBorn.set(n.ring, at);
    });

    // A new band makes the map larger. The view follows, unless the reader placed it by hand.
    const reach = reachOf();
    if (s.size.w > 0 && (!s.fitted || (Math.abs(reach - s.lastReach) > 1 && !s.userMoved))) {
      fitCamera(s.fitted);
      s.fitted = true;
    }
    s.lastReach = reach;
    s.redraw();
    // The camera helpers read refs only, so they are not inputs of this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions]);

  useEffect(() => {
    if (fitKey === undefined) return;
    fitCamera(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useEffect(() => {
    const s = state.current;
    if (split && !s.splitAt) s.splitAt = performance.now();
    if (!split) s.splitAt = 0;
    s.redraw();
  }, [net, selection, busy, supply, split, describe]);

  // When each line and each address first takes part, for the replay.
  useEffect(() => {
    const s = state.current;
    s.edgeFirst = new Map();
    s.nodeFirst = new Map();
    steps.forEach((step, i) => {
      if (!s.edgeFirst.has(step.edge)) s.edgeFirst.set(step.edge, i);
      if (!s.nodeFirst.has(step.from)) s.nodeFirst.set(step.from, { i, sender: true });
      if (!s.nodeFirst.has(step.to)) s.nodeFirst.set(step.to, { i, sender: false });
    });
    s.redraw();
  }, [steps]);

  useEffect(() => {
    const s = state.current;
    s.playhead = replay.at;
    s.playing = replay.playing && replay.at !== null && !s.reduced;
    s.lastFrame = 0;
    s.redraw();
    // Only a change the reader made moves the replay. Progress reports do not come back in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay.rev]);

  // --- drawing --------------------------------------------------------------

  function draw(ctx: CanvasRenderingContext2D, now: number) {
    const s = state.current;
    const L = live.current;
    const { net: g, positions: pos } = L;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = s.size;
    const unit = L.options.core / 46;

    if (s.camTo && s.camFrom) {
      const t = clamp((now - s.camStart) / 680, 0, 1);
      const e = easeOut(t);
      s.cam = { x: s.camFrom.x + (s.camTo.x - s.camFrom.x) * e, y: s.camFrom.y + (s.camTo.y - s.camFrom.y) * e, z: s.camFrom.z + (s.camTo.z - s.camFrom.z) * e };
      if (t >= 1) s.camTo = null;
    }
    const cam = s.cam;
    const dt = s.lastFrame ? Math.min(64, now - s.lastFrame) : 16;
    s.lastFrame = now;

    // --- replay clock ---
    if (s.playing && s.playhead !== null) {
      if (s.reduced) {
        // Motion was turned off while the replay ran: it stops at the transfer it had reached.
        s.playing = false;
        s.playhead = clamp(Math.floor(s.playhead), 0, Math.max(0, L.steps.length - 1));
        L.onReplay(s.playhead, false);
      } else {
        const perSecond = clamp(L.steps.length / 16, 2.4, 9);
        s.playhead += (dt / 1000) * perSecond;
        if (s.playhead >= L.steps.length + FLIGHT + PULSE) {
          s.playhead = null;
          s.playing = false;
          s.reported = now;
          L.onReplay(null, false);
        } else if (now - s.reported > 110) {
          s.reported = now;
          L.onReplay(s.playhead, true);
        }
      }
    }
    const ph = s.playhead;
    // Paused, the picture stands at one transfer: it and every earlier one are done.
    const stand = ph !== null && !s.playing ? clamp(Math.round(ph), 0, Math.max(0, L.steps.length - 1)) : -1;

    // --- places and sizes ---
    const glide = s.reduced ? 1 : 1 - Math.exp(-dt / 170);
    let moving = false;
    for (const [id, p] of pos) {
      const cur = s.shown.get(id);
      if (!cur || (Math.abs(p.x - cur.x) < 0.3 && Math.abs(p.y - cur.y) < 0.3)) s.shown.set(id, { x: p.x, y: p.y });
      else {
        cur.x += (p.x - cur.x) * glide;
        cur.y += (p.y - cur.y) * glide;
        moving = true;
      }
    }
    for (const id of [...s.shown.keys()]) if (!pos.has(id)) s.shown.delete(id);

    const target = (n: TokenNode): number => {
      if (n.tier === "core") return L.options.core;
      const least = n.tier === "hub" ? 7.4 : 4.3;
      // A balance that was read sets the size: the area follows the share of the supply.
      if (n.balance !== null && L.supply && L.supply > BigInt(0)) {
        const share = Number((n.balance * BigInt(1_000_000)) / L.supply) / 1_000_000;
        return clamp(3.6 + 27 * Math.sqrt(Math.min(1, share)), least, n.tier === "hub" ? 17 : 15) * unit;
      }
      return least * unit;
    };
    const ease = s.reduced ? 1 : 1 - Math.exp(-dt / 150);
    for (const n of g.nodes.values()) {
      const want = target(n);
      const cur = s.radii.get(n.id);
      if (cur === undefined || Math.abs(want - cur) < 0.15) s.radii.set(n.id, want);
      else {
        s.radii.set(n.id, cur + (want - cur) * ease);
        moving = true;
      }
    }
    for (const id of [...s.radii.keys()]) if (!g.nodes.has(id)) s.radii.delete(id);
    s.moving = moving;
    const radius = (id: string) => s.radii.get(id) ?? 4;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const grown = (id: string): number => {
      if (s.reduced) return 1;
      const b = s.born.get(id);
      if (b === undefined) return 1;
      return easeOut(clamp((now - b) / 760, 0, 1));
    };
    /** How much of an address a replay shows. The token, program accounts and the largest owners are always there. */
    const played = (n: TokenNode): number => {
      if (ph === null || n.tier === "core" || n.tier === "hub" || n.rank !== null) return 1;
      const first = s.nodeFirst.get(n.id);
      if (!first) return 0;
      if (stand >= 0) return first.i <= stand ? 1 : 0;
      // A sender is there before its transfer leaves. A receiver appears as the transfer arrives.
      const from = first.sender ? first.i - 0.35 : first.i + FLIGHT * 0.55;
      return clamp((ph - from) / 0.35, 0, 1);
    };

    // What is emphasised: the hovered or selected thing and its direct surroundings. The token touches everything, so it dims nothing.
    const focusOn = s.hover ?? L.selection ?? (s.kbd ? ({ type: "node", id: s.kbd } as TokenSelection) : null);
    let litNodes: Set<string> | null = null;
    let litEdges: Set<string> | null = null;
    if (focusOn && !(focusOn.type === "node" && focusOn.id === g.mint)) {
      litNodes = new Set();
      litEdges = new Set();
      if (focusOn.type === "node") {
        litNodes.add(focusOn.id);
        for (const e of g.edges.values()) {
          if (e.from === focusOn.id || e.to === focusOn.id) {
            litEdges.add(e.id);
            litNodes.add(e.from);
            litNodes.add(e.to);
          }
        }
      } else {
        const e = g.edges.get(focusOn.id);
        if (e) {
          litEdges.add(e.id);
          litNodes.add(e.from);
          litNodes.add(e.to);
        }
      }
      if (litNodes.size === 0) {
        litNodes = null;
        litEdges = null;
      }
    }
    const focusEdge = focusOn?.type === "edge" ? g.edges.get(focusOn.id) : undefined;
    const dimEdge = s.hover ? 0.12 : 0.3;
    const dimNode = s.hover ? 0.28 : 0.55;

    // --- lines ---
    let maxAmount = 1;
    const amountOf = (e: GEdge) => Number(e.assets.get(g.mint)?.amount ?? BigInt(0));
    for (const e of g.edges.values()) maxAmount = Math.max(maxAmount, amountOf(e));
    const drawn: DrawnEdge[] = [];
    const byId = new Map<string, DrawnEdge>();
    const lane = LANE * unit;
    const outerFrom = (L.options.rings.holder + L.options.rings.active) / 2;
    for (const e of g.edges.values()) {
      const pf = s.shown.get(e.from);
      const pt = s.shown.get(e.to);
      if (!pf || !pt) continue;
      // A pair with transfers both ways gets two lines side by side.
      const off = g.edges.has(`${e.to}>${e.from}`) ? (e.from < e.to ? -4.5 : 4.5) * unit : 0;
      let flow = s.flows.get(e.id);
      if (!flow || flow.ax !== pf.x || flow.ay !== pf.y || flow.bx !== pt.x || flow.by !== pt.y || flow.off !== off || flow.lane !== lane) {
        flow = { ax: pf.x, ay: pf.y, bx: pt.x, by: pt.y, off, lane, ...flowPath(pf, pt, L.shape, { lane, outerFrom, off, sections: 32 }) };
        s.flows.set(e.id, flow);
      }
      const weight = Math.log1p(amountOf(e)) / Math.log1p(maxAmount);
      const base = (1 + 5.2 * Math.pow(weight, 2.2)) * unit;
      const d: DrawnEdge = { edge: e, pts: flow.points, outward: !flow.flipped, color: e.to === g.mint ? T.burn : T.ink, w0: base, w1: Math.max(0.75, base * 0.36) };
      drawn.push(d);
      byId.set(e.id, d);
    }
    for (const id of [...s.flows.keys()]) if (!byId.has(id)) s.flows.delete(id);
    // Thin lines first, so the heavy ones lie on top.
    drawn.sort((x, y) => x.w0 - y.w0);
    s.edges = drawn;

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.z, cam.z);

    // --- the bands of the stone, as quiet outlines ---
    const rings: [number, number][] = [
      [1, L.options.rings.hub],
      [2, L.options.rings.holder],
      [3, L.options.rings.active],
    ];
    for (const [ring, r] of rings) {
      const at = s.ringBorn.get(ring);
      if (at === undefined) continue;
      const a = s.reduced ? 1 : easeOut(clamp((now - at) / 900, 0, 1));
      if (a <= 0) continue;
      const pts = bandPoints(L.shape, 1, 0, 0, r, 96);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.strokeStyle = alpha(T.faint, 0.7 * a);
      ctx.lineWidth = 1 / cam.z;
      ctx.stroke();
    }

    const SEG = 32;
    const half = (d: DrawnEdge, t: number) => (d.w0 + (d.w1 - d.w0) * Math.pow(t, 0.8)) / 2;
    /** An arrowhead on a line, pointing the way the tokens went. */
    const arrow = (d: DrawnEdge, t: number, size: number, color: string) => {
      const pt = flowAt(d.pts, t);
      const tan = flowTangent(d.pts, t);
      const dir = d.outward ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(pt.x + tan.x * size * dir, pt.y + tan.y * size * dir);
      ctx.lineTo(pt.x - tan.x * size * 0.6 * dir - tan.y * size * 0.7, pt.y - tan.y * size * 0.6 * dir + tan.x * size * 0.7);
      ctx.lineTo(pt.x - tan.x * size * 0.6 * dir + tan.y * size * 0.7, pt.y - tan.y * size * 0.6 * dir - tan.x * size * 0.7);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    for (const d of drawn) {
      let t0 = 0;
      let t1 = Math.min(grown(d.edge.from), grown(d.edge.to));
      if (ph !== null) {
        // In a replay a line grows with its first transfer, in the direction that transfer went.
        const first = s.edgeFirst.get(d.edge.id);
        const p = first === undefined ? 0 : stand >= 0 ? (first <= stand ? 1 : 0) : easeInOut(clamp((ph - first) / FLIGHT, 0, 1));
        if (d.outward) t1 = Math.min(t1, p);
        else {
          t0 = 1 - Math.min(t1, p);
          t1 = 1;
        }
      }
      if (t1 - t0 <= 0.002) continue;
      const lit = !litEdges || litEdges.has(d.edge.id);
      const emphasised = !!litEdges && litEdges.has(d.edge.id);
      const strength = lit ? (emphasised ? 1 : 0.74) : dimEdge;
      const left: Point[] = [];
      const right: Point[] = [];
      const n = Math.max(2, Math.ceil(SEG * (t1 - t0)));
      for (let i = 0; i <= n; i++) {
        const t = t0 + ((t1 - t0) * i) / n;
        const pt = flowAt(d.pts, t);
        const tan = flowTangent(d.pts, t);
        const hw = half(d, t);
        left.push({ x: pt.x - tan.y * hw, y: pt.y + tan.x * hw });
        right.push({ x: pt.x + tan.y * hw, y: pt.y - tan.x * hw });
      }
      // Strong where the line is a stem near the core, lighter where it is a root far out.
      const first = d.pts[0];
      const last = d.pts[d.pts.length - 1];
      const r0 = Math.hypot(first.x, first.y);
      const r1 = Math.hypot(last.x, last.y);
      let grad: CanvasGradient | string;
      if (r1 - r0 > 8) {
        const radial = ctx.createRadialGradient(0, 0, r0, 0, 0, r1);
        radial.addColorStop(0, alpha(d.color, 0.9 * strength));
        radial.addColorStop(1, alpha(d.color, 0.46 * strength));
        grad = radial;
      } else grad = alpha(d.color, 0.72 * strength);
      ctx.beginPath();
      ctx.moveTo(left[0].x, left[0].y);
      for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      if (ph !== null || t1 < 1 || !lit) continue;
      if (s.reduced) {
        // A still arrowhead says which way the tokens went.
        arrow(d, 0.6, Math.max(4.2, d.w0 * 0.95), alpha(d.color, 0.95 * strength));
        continue;
      }
      // A bead travels along the line in the direction of the transfer.
      const count = Math.min(2, 1 + Math.floor(Math.log2(Math.max(1, d.edge.movements.length)) / 2));
      const phase = (seedOf(d.edge.id) % 10000) / 10000;
      const speed = 0.15 + phase * 0.07;
      for (let k = 0; k < count; k++) {
        const u = (now / 1000) * speed + phase + k / count;
        const travel = u - Math.floor(u);
        const t = d.outward ? travel : 1 - travel;
        const pt = flowAt(d.pts, t);
        const hw = half(d, t);
        const fade = Math.min(1, Math.sin(Math.PI * travel) * 1.7);
        const r = Math.max(1.9, hw * 0.58);
        if (r > hw - 0.9) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r + 1.1, 0, Math.PI * 2);
          ctx.fillStyle = alpha(d.color, fade * strength);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fillStyle = alpha(T.pearl, fade * strength);
        ctx.fill();
      }
    }

    // --- addresses ---
    const hits: Hit[] = [];
    const labels: { n: TokenNode; sx: number; sy: number; r: number; ux: number; uy: number; lit: boolean; strong: boolean; a: number }[] = [];
    const ordered = [...g.nodes.values()].sort((x, y) => RING_ORDER[y.tier] - RING_ORDER[x.tier]);
    for (const n of ordered) {
      const p = s.shown.get(n.id);
      if (!p) continue;
      const gp = grown(n.id);
      const appear = (n.tier === "core" ? easeOut(clamp(gp * 1.5, 0, 1)) : clamp((gp - 0.55) / 0.45, 0, 1)) * played(n);
      if (appear <= 0) continue;
      const r = radius(n.id);
      const lit = !litNodes || litNodes.has(n.id);
      // The address in focus, or the two ends of the line in focus, always carry their names.
      const strong = !!focusOn && (focusOn.type === "node" ? focusOn.id === n.id : focusEdge !== undefined && (focusEdge.from === n.id || focusEdge.to === n.id));
      const a = (lit ? 1 : dimNode) * appear;

      ctx.save();
      ctx.translate(p.x, p.y);
      const scale = 0.55 + 0.45 * appear;
      ctx.scale(scale, scale);
      ctx.globalAlpha = a;
      if (n.tier === "core") drawCore(ctx, r, now);
      else drawMark(ctx, n, r, unit);

      if (n.tier === "core" && L.busy) {
        // Reading transactions: a short arc circles the stone.
        const turn = s.reduced ? 0 : (now / 900) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.12 + 6, turn * Math.PI * 2, turn * Math.PI * 2 + Math.PI * 0.9);
        ctx.strokeStyle = alpha(T.ink, 0.9);
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      const selected = L.selection?.type === "node" && L.selection.id === n.id;
      if (selected || s.kbd === n.id) {
        // A solid ring marks the selection, a dashed one the keyboard position.
        ctx.beginPath();
        ctx.arc(0, 0, (n.tier === "core" ? r * 1.12 : n.tier === "hub" ? r * 1.3 : r) + 5.5, 0, Math.PI * 2);
        if (!selected) ctx.setLineDash([3.5, 3]);
        ctx.strokeStyle = alpha(T.ink, 0.92);
        ctx.lineWidth = 1.5 / Math.max(0.6, cam.z);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      const sx = p.x * cam.z + cam.x;
      const sy = p.y * cam.z + cam.y;
      const far = Math.hypot(p.x, p.y) || 1;
      hits.push({ id: n.id, x: sx, y: sy, r: n.tier === "core" ? r * cam.z : Math.max(12, r * cam.z + 4) });
      labels.push({ n, sx, sy, r: r * cam.z, ux: p.x / far, uy: p.y / far, lit, strong, a });
    }

    // --- a replay: transfers in flight, or the one the picture stands at ---
    if (ph !== null && stand < 0) {
      const from = Math.max(0, Math.floor(ph - FLIGHT - PULSE));
      const to = Math.min(L.steps.length - 1, Math.floor(ph));
      for (let i = from; i <= to; i++) {
        const step = L.steps[i];
        const d = byId.get(step.edge);
        if (!d) continue;
        const u = (ph - i) / FLIGHT;
        const color = step.to === g.mint ? T.burn : T.ink;
        if (u < 1) {
          const e = easeInOut(clamp(u, 0, 1));
          for (let k = 3; k >= 0; k--) {
            const back = clamp(e - k * 0.045, 0, 1);
            const pt = flowAt(d.pts, d.outward ? back : 1 - back);
            const r = (k === 0 ? 4.4 : 3.2 - k * 0.6) * unit;
            if (k === 0) {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, r + 1.4, 0, Math.PI * 2);
              ctx.fillStyle = color;
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
            ctx.fillStyle = k === 0 ? T.pearl : alpha(color, 0.28 - k * 0.06);
            ctx.fill();
          }
        } else {
          // Arrived: a ring opens around the address that received.
          const v = (ph - i - FLIGHT) / PULSE;
          const p = s.shown.get(step.to);
          if (p && v < 1) {
            const base = step.to === g.mint ? L.options.core * 1.1 : radius(step.to);
            ctx.beginPath();
            ctx.arc(p.x, p.y, base + 3 + 15 * easeOut(v) * unit, 0, Math.PI * 2);
            ctx.strokeStyle = alpha(color, 0.7 * (1 - v));
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      }
    } else if (stand >= 0 && L.steps[stand]) {
      const step = L.steps[stand];
      const d = byId.get(step.edge);
      const color = step.to === g.mint ? T.burn : T.ink;
      if (d) arrow(d, 0.56, Math.max(6.5, d.w0 * 1.25) * unit, color);
      const p = s.shown.get(step.to);
      if (p) {
        const base = step.to === g.mint ? L.options.core * 1.1 : radius(step.to);
        ctx.beginPath();
        ctx.arc(p.x, p.y, base + 6 * unit, 0, Math.PI * 2);
        ctx.strokeStyle = alpha(color, 0.85);
        ctx.lineWidth = 1.5 / Math.max(0.6, cam.z);
        ctx.stroke();
      }
    }
    ctx.restore();

    // --- labels, in screen space so they stay one size ---
    const measure = (font: string, text: string): number => {
      const key = `${font}|${text}`;
      let width = s.widths.get(key);
      if (width === undefined) {
        ctx.font = font;
        width = ctx.measureText(text).width;
        if (s.widths.size > 4000) s.widths.clear();
        s.widths.set(key, width);
      }
      return width;
    };
    /** Shortens a label to the room it has. Both ends are kept: where names share a beginning, the end tells them apart. */
    const fit = (font: string, text: string, room: number): string => {
      if (measure(font, text) <= room) return text;
      const key = `${font}|${Math.round(room)}|${text}`;
      const known = s.fitted_.get(key);
      if (known !== undefined) return known;
      let head = Math.ceil(text.length / 2);
      let tail = text.length - head;
      let out = "…";
      while (head + tail > 2) {
        if (head > tail) head -= 1;
        else tail -= 1;
        const shorter = `${text.slice(0, head).trimEnd()}…${text.slice(text.length - tail).trimStart()}`;
        if (measure(font, shorter) <= room) {
          out = shorter;
          break;
        }
      }
      if (s.fitted_.size > 2000) s.fitted_.clear();
      s.fitted_.set(key, out);
      return out;
    };

    const TITLE = `500 12.5px ${s.font}`;
    const SUB = `11.5px ${s.font}`;
    const placed: Box[] = [];
    // A label never covers another address.
    const marks = labels.map((l) => ({ id: l.n.id, box: { x0: l.sx - l.r - 2, y0: l.sy - l.r - 2, x1: l.sx + l.r + 2, y1: l.sy + l.r + 2 } }));
    const blocked = (b: Box, self: string) => placed.some((p) => touches(b, p)) || marks.some((m) => m.id !== self && touches(b, m.box));
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;

    // The token's name stands under its stone.
    const coreLabel = labels.find((l) => l.n.tier === "core");
    if (coreLabel && coreLabel.a > 0.5) {
      const { title } = L.describe(coreLabel.n);
      const font = `500 13px ${s.font}`;
      const tw = measure(font, title);
      const ly = coreLabel.sy + coreLabel.r * 1.14 + 15;
      const plate = { x0: coreLabel.sx - tw / 2 - 7, y0: ly - 11, x1: coreLabel.sx + tw / 2 + 7, y1: ly + 11 };
      placed.push(plate);
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.fillStyle = alpha(T.plate, 0.92 * coreLabel.a);
      ctx.fillRect(plate.x0, plate.y0, plate.x1 - plate.x0, plate.y1 - plate.y0);
      ctx.fillStyle = alpha(T.ink, 0.96 * coreLabel.a);
      ctx.fillText(title, coreLabel.sx, ly);
    }

    // The emphasised address first, then program accounts, the largest owners, and the heaviest of the rest.
    const weightOfLabel = (n: TokenNode) => Number(n.balance ?? BigInt(0)) + Number(n.received + n.sent);
    const order = labels
      .filter((l) => l.n.tier !== "core")
      .sort((x, y) => Number(y.strong) - Number(x.strong) || RING_ORDER[x.n.tier] - RING_ORDER[y.n.tier] || (x.n.rank ?? 999) - (y.n.rank ?? 999) || weightOfLabel(y.n) - weightOfLabel(x.n));
    const showAll = cam.z >= READS;
    const showSub = cam.z >= DETAIL;
    const crowded = isCrowded(L.net.nodes.size);
    for (const item of order) {
      const { n, sx, sy, r, ux, uy, lit, strong } = item;
      const a = clamp((item.a - 0.6) / 0.4, 0, 1) * (lit ? 1 : dimNode);
      if (a <= 0) continue;
      if (!showAll && !strong) continue;
      const { title, sub } = L.describe(n);
      const most = w < 560 ? 104 : 176;
      // The lines along a band run just outside it, so a program account carries its label beyond them.
      const gap = n.tier === "hub" ? Math.max(r + 8, (LANE + 9) * unit * cam.z + 6) : r + 8;
      // Every place on its list, as it would be drawn there. A label that finds none free is left out.
      const places = labelChoices(ux, { twoLines: (showSub || strong) && !!sub, fixed: strong, crowded }).map((choice) => {
        // Beside its address a label has the room that is left to the edge of the view.
        const room = strong || !choice.side ? most : Math.min(most, ux >= 0 ? w - 6 - (sx + gap) : sx - gap - 6);
        const shownTitle = fit(TITLE, title, room);
        const shownSub = choice.lines === 2 ? fit(SUB, sub, room) : "";
        const width = Math.max(measure(TITLE, shownTitle), shownSub ? measure(SUB, shownSub) : 0);
        const spot = labelSpot({ x: sx, y: sy, ux, uy, gap, width, viewWidth: w }, choice);
        const b = spot.box;
        const free = room >= 40 && (strong || !(blocked(b, n.id) || b.x0 < 2 || b.x1 > w - 2 || b.y0 < 2 || b.y1 > h - 2));
        return { spot, title: shownTitle, sub: shownSub, free, whole: shownTitle === title && (choice.lines === 1 || shownSub === sub), near: choice.near };
      });
      const found = places[firstFit(places)];
      if (!found) continue;
      const { box, x: tx, y: ty, align } = found.spot;
      const shownTitle = found.title;
      const shownSub = found.sub;
      const twoLines = shownSub !== "";
      placed.push(box);
      if (strong) {
        ctx.fillStyle = alpha(T.plate, 0.94);
        ctx.fillRect(box.x0 - 3, box.y0 - 2, box.x1 - box.x0 + 6, box.y1 - box.y0 + 4);
      }
      ctx.textAlign = align;
      ctx.font = TITLE;
      // A halo in the colour of the paper keeps the text readable where lines pass behind it.
      ctx.strokeStyle = alpha(T.plate, 0.92 * a);
      if (!strong) ctx.strokeText(shownTitle, tx, twoLines ? ty - 7 : ty);
      ctx.fillStyle = alpha(T.ink, (strong ? 1 : 0.94) * a);
      ctx.fillText(shownTitle, tx, twoLines ? ty - 7 : ty);
      if (twoLines) {
        ctx.font = SUB;
        if (!strong) ctx.strokeText(shownSub, tx, ty + 8);
        ctx.fillStyle = alpha(T.soft, a);
        ctx.fillText(shownSub, tx, ty + 8);
      }
      const hit = hits.find((x) => x.id === n.id);
      if (hit) hit.box = { x0: Math.min(box.x0, sx - 8), y0: Math.min(box.y0, sy - 12), x1: Math.max(box.x1, sx + 8), y1: Math.max(box.y1, sy + 12) };
    }

    // --- a note on the hovered or selected line ---
    if (focusOn?.type === "edge") {
      const d = byId.get(focusOn.id);
      if (d) {
        const mid = flowAt(d.pts, 0.5);
        const text = L.describeEdge(d.edge);
        const font = `500 12px ${s.font}`;
        const tw = measure(font, text);
        const x = clamp(mid.x * cam.z + cam.x, tw / 2 + 14, w - tw / 2 - 14);
        const y = clamp(mid.y * cam.z + cam.y - 20, 16, h - 16);
        ctx.font = font;
        ctx.textAlign = "center";
        ctx.fillStyle = T.ink;
        ctx.fillRect(x - tw / 2 - 10, y - 13, tw + 20, 26);
        ctx.fillStyle = T.plate;
        ctx.fillText(text, x, y + 0.5);
      }
    }
    s.hits = hits;
  }

  /**
   * The token: a cut stone. Before the largest accounts are read it carries the bands of the emblem.
   * Once they are, each band is a part of the supply: what programs hold at the core, the other
   * listed accounts around it, and everyone else outside. A band's area follows its share.
   */
  function drawCore(ctx: CanvasRenderingContext2D, r: number, now: number) {
    const s = state.current;
    const L = live.current;
    const contour = (t: number, turn: number) => {
      const pts = bandPoints(L.shape, t, 0, 0, r, 44);
      const c = Math.cos(turn);
      const sn = Math.sin(turn);
      pts.forEach(([x, y], i) => {
        const rx = x * c - y * sn;
        const ry = x * sn + y * c;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.closePath();
    };
    // The bands sway a little against each other, like light on a polished face.
    const sway = (i: number) => (s.reduced ? 0 : Math.sin(now / 2600 + i * 1.3) * 0.04);
    const seam = Math.max(0.06, 1.8 / r);
    const fade = L.split && !s.reduced ? clamp((now - s.splitAt) / 700, 0, 1) : L.split ? 1 : 0;

    ctx.beginPath();
    contour(1, sway(0));
    ctx.fillStyle = T.plate;
    ctx.fill();

    const base = ctx.globalAlpha;
    if (fade < 1) {
      ctx.globalAlpha = base * (1 - fade);
      ctx.beginPath();
      contour(1, sway(0));
      let edge = 1;
      for (let i = 2; i >= 1; i--) {
        edge -= (1 - seam * 2) / 3;
        contour(edge, sway(i));
        edge -= seam;
        contour(edge, sway(i));
      }
      ctx.fillStyle = T.ink;
      ctx.fill("evenodd");
    }
    if (fade > 0 && L.split) {
      ctx.globalAlpha = base * fade;
      const held = clamp(L.split.programHeld, 0, 1);
      const wallets = clamp(L.split.wallets, 0, 1 - held);
      // Area grows with the square of the radius. A share that exists always gets a band that can be seen.
      const t1 = held > 0 ? Math.max(0.16, Math.sqrt(held)) : 0;
      const t2 = wallets > 0 ? Math.min(0.94, Math.max(t1 + seam + 0.09, Math.sqrt(held + wallets))) : t1;
      // Everyone else: the light outer band, with the outline of the stone.
      ctx.beginPath();
      contour(1, sway(0));
      ctx.fillStyle = T.wash;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = T.ink;
      ctx.stroke();
      if (wallets > 0) {
        ctx.beginPath();
        contour(Math.min(0.98, t2 + seam), sway(1));
        ctx.fillStyle = T.plate;
        ctx.fill();
        ctx.beginPath();
        contour(t2, sway(1));
        ctx.fillStyle = T.ink;
        ctx.fill();
      }
      if (held > 0) {
        ctx.beginPath();
        contour(t1 + seam, sway(2));
        ctx.fillStyle = T.plate;
        ctx.fill();
        ctx.beginPath();
        contour(t1, sway(2));
        ctx.fillStyle = HELD;
        ctx.fill();
      }
    }
    ctx.globalAlpha = base;
  }

  /**
   * An address on a band. A square is an account a program controls. A filled circle holds the token,
   * an open one holds none of it now, and a grey one has not been read.
   */
  function drawMark(ctx: CanvasRenderingContext2D, n: TokenNode, r: number, unit: number) {
    if (n.tier === "hub") {
      const k = r * 0.9;
      ctx.beginPath();
      ctx.rect(-k, -k, k * 2, k * 2);
      ctx.fillStyle = T.plate;
      ctx.fill();
      ctx.lineWidth = 1.8 * unit;
      ctx.strokeStyle = HELD;
      ctx.stroke();
      if (n.balance !== null && n.balance > BigInt(0)) {
        const inner = Math.max(1.6, k - 3.4 * unit);
        ctx.beginPath();
        ctx.rect(-inner, -inner, inner * 2, inner * 2);
        ctx.fillStyle = HELD;
        ctx.fill();
      }
      return;
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (n.balance === null) {
      ctx.fillStyle = T.soft;
      ctx.fill();
    } else if (n.balance > BigInt(0)) {
      ctx.fillStyle = T.ink;
      ctx.fill();
    } else {
      ctx.fillStyle = T.plate;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = T.ink;
      ctx.stroke();
    }
  }

  // --- main loop ------------------------------------------------------------
  // Everything it reads is in refs, so it starts once and never restarts.

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    const s = state.current;
    s.font = getComputedStyle(wrap).fontFamily || s.font;
    // A web font that arrives later changes every width that was measured before.
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      s.widths.clear();
      s.fitted_.clear();
      s.redraw();
    });

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => {
      s.reduced = mq.matches;
      s.redraw();
    };
    onMq();
    mq.addEventListener("change", onMq);

    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const changed = Math.abs(r.width - s.size.w) > 0.5 || Math.abs(r.height - s.size.h) > 0.5;
      s.size = { w: r.width, h: r.height };
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      if (changed && (!s.userMoved || !s.fitted)) {
        fitCamera(false);
        s.fitted = true;
        s.lastReach = reachOf();
      }
      s.redraw();
    });
    ro.observe(wrap);

    const io = new IntersectionObserver(([entry]) => {
      s.visible = entry.isIntersecting;
      s.lastFrame = 0;
      s.redraw();
    });
    io.observe(wrap);
    const onVis = () => {
      s.lastFrame = 0;
      s.redraw();
    };
    document.addEventListener("visibilitychange", onVis);

    // The loop asks for the next frame only while something moves. Out of sight, with the tab in the
    // background, and at rest under reduced motion it sleeps until redraw() wakes it.
    const frame = (now: number) => {
      s.raf = 0;
      if (!s.visible || document.hidden) return;
      const awake = () => !s.reduced || s.camTo !== null || s.moving || s.dirty || s.playing;
      if (awake()) {
        s.dirty = false;
        draw(ctx, now);
      }
      if (awake()) s.wake();
    };
    s.wake = () => {
      if (!s.raf) s.raf = requestAnimationFrame(frame);
    };
    s.wake();

    return () => {
      alive = false;
      s.wake = () => {};
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      ro.disconnect();
      io.disconnect();
      mq.removeEventListener("change", onMq);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- pointer and keyboard -------------------------------------------------

  const pick = (x: number, y: number): TokenSelection | null => {
    const s = state.current;
    let best: Hit | null = null;
    let bestD = Infinity;
    for (const hit of s.hits) {
      const d = Math.hypot(hit.x - x, hit.y - y);
      const inBox = hit.box && x >= hit.box.x0 && x <= hit.box.x1 && y >= hit.box.y0 && y <= hit.box.y1;
      if (d <= hit.r || inBox) {
        const score = inBox && d > hit.r ? d + 1000 : d;
        if (score < bestD) {
          best = hit;
          bestD = score;
        }
      }
    }
    if (best) return { type: "node", id: best.id };
    const wx = (x - s.cam.x) / s.cam.z;
    const wy = (y - s.cam.y) / s.cam.z;
    let edge: DrawnEdge | null = null;
    let edgeD = 8 / s.cam.z;
    for (const d of s.edges) {
      const dist = flowDistance(d.pts, wx, wy) - d.w0 / 2;
      if (dist < edgeD) {
        edgeD = dist;
        edge = d;
      }
    }
    return edge ? { type: "edge", id: edge.edge.id } : null;
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const s = state.current;
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | null = null;
    let pinch: { dist: number; z: number } | null = null;
    let lastTap = { t: 0, id: "" };

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    /** The pointer over empty paper: a hand where the map can be dragged. */
    const idle = () => (live.current.fixed ? "default" : "grab");
    const setHover = (next: TokenSelection | null) => {
      const cur = s.hover;
      if (cur?.type === next?.type && cur?.id === next?.id) return;
      s.hover = next;
      s.redraw();
      canvas.style.cursor = next ? "pointer" : idle();
    };

    const onDown = (e: PointerEvent) => {
      const p = local(e);
      pointers.set(e.pointerId, p);
      // A fixed map is neither dragged nor pinched. The press is still the start of a click.
      if (live.current.fixed) return;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), z: s.cam.z };
        drag = null;
        return;
      }
      drag = { x: p.x, y: p.y, camX: s.cam.x, camY: s.cam.y, moved: false };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const p = local(e);
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2;
        const cy = (a.y + b.y) / 2;
        const z = clamp((pinch.z * dist) / pinch.dist, 0.2, 2.8);
        const k = z / s.cam.z;
        s.cam = { z, x: cx - (cx - s.cam.x) * k, y: cy - (cy - s.cam.y) * k };
        s.camTo = null;
        s.userMoved = true;
        s.redraw();
        return;
      }
      if (drag) {
        const dx = p.x - drag.x;
        const dy = p.y - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
          drag.moved = true;
          canvas.style.cursor = "grabbing";
        }
        if (drag.moved) {
          s.cam = { ...s.cam, x: drag.camX + dx, y: drag.camY + dy };
          s.camTo = null;
          s.userMoved = true;
          s.redraw();
        }
        return;
      }
      if (e.pointerType !== "touch") setHover(pick(p.x, p.y));
    };
    const onUp = (e: PointerEvent) => {
      const p = local(e);
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size < 2) pinch = null;
        return;
      }
      const wasDrag = drag?.moved;
      drag = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor = s.hover ? "pointer" : idle();
      if (wasDrag) return;
      const target = pick(p.x, p.y);
      const now = performance.now();
      if (target?.type === "node" && lastTap.id === target.id && now - lastTap.t < 380) {
        lastTap = { t: 0, id: "" };
        live.current.onOpen(target.id);
        return;
      }
      lastTap = { t: now, id: target?.type === "node" ? target.id : "" };
      live.current.onSelect(target);
    };
    const onLeave = () => {
      if (!drag) setHover(null);
    };
    const onCancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      drag = null;
      pinch = null;
    };
    const onWheel = (e: WheelEvent) => {
      // Plain scrolling belongs to the page. Zoom only on pinch or with Ctrl / Cmd held.
      if (live.current.fixed || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const p = local(e);
      zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("wheel", onWheel);
    };
    // The handlers read refs only, so they are attached once.
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const s = state.current;
    const L = live.current;
    const current = s.kbd && L.net.nodes.has(s.kbd) ? s.kbd : L.selection?.type === "node" && L.net.nodes.has(L.selection.id) ? L.selection.id : L.net.mint;
    const from = L.positions.get(current);
    const move = (dx: number, dy: number) => {
      if (!from) return;
      let best: string | null = null;
      let bestScore = Infinity;
      for (const [id, p] of L.positions) {
        if (id === current || !L.net.nodes.has(id)) continue;
        const vx = p.x - from.x;
        const vy = p.y - from.y;
        const along = vx * dx + vy * dy;
        if (along <= 1) continue;
        const across = Math.abs(vx * dy - vy * dx);
        const score = along + across * 1.8;
        if (score < bestScore) {
          bestScore = score;
          best = id;
        }
      }
      if (!best) return;
      s.kbd = best;
      s.redraw();
      reveal(best);
      const d = L.describe(L.net.nodes.get(best)!);
      setAnnounce(`${d.title}${d.sub ? ", " + d.sub : ""}`);
    };
    switch (e.key) {
      case "ArrowRight":
        e.preventDefault();
        move(1, 0);
        break;
      case "ArrowLeft":
        e.preventDefault();
        move(-1, 0);
        break;
      case "ArrowDown":
        e.preventDefault();
        move(0, 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        move(0, -1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (!s.kbd) s.kbd = current;
        L.onSelect({ type: "node", id: s.kbd ?? current });
        s.redraw();
        break;
      case "e":
      case "E":
        if (!e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          L.onOpen(s.kbd ?? current);
        }
        break;
      case "Escape":
        s.kbd = null;
        s.redraw();
        L.onSelect(null);
        break;
      case "+":
      case "=":
        if (!L.fixed) zoomAt(1.25);
        break;
      case "-":
        if (!L.fixed) zoomAt(0.8);
        break;
      case "0":
        if (!L.fixed) fitCamera(true);
        break;
    }
  };

  return (
    <div ref={wrapRef} className={fixed ? `${styles.wrap} ${styles.ambient}` : styles.wrap}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => {
          state.current.kbd = null;
          state.current.redraw();
        }}
      />
      {!fixed && (
        <div className={styles.zoom}>
          <button type="button" onClick={() => zoomAt(1.25)} aria-label="Zoom in">
            <IconPlus />
          </button>
          <button type="button" onClick={() => zoomAt(0.8)} aria-label="Zoom out">
            <IconMinus />
          </button>
          <button type="button" onClick={() => fitCamera(true)} aria-label="Fit the map to the view">
            <IconFit />
          </button>
        </div>
      )}
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
