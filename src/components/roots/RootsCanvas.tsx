"use client";

import { useEffect, useRef, useState } from "react";
import { groundRadii, groundReach } from "@/lib/agate/ground";
import { alpha, GROUND, STONE, STONE_COLOURS } from "@/lib/agate/palette";
import { bandPoints, bandRadius, seedOf, stoneShape, type StoneShape } from "@/lib/agate/shape";
import { focusRows, type LayoutOptions, type Point } from "@/lib/graph/layout";
import { arrivedLines } from "@/lib/graph/live";
import { spreadRows } from "@/lib/graph/rows";
import type { GEdge, GNode, Graph } from "@/lib/graph/model";
import { Arrivals, drawArrival } from "../agate/arrival";
import { StoneGround } from "../agate/stoneGround";
import { IconFit, IconMinus, IconPlus } from "../icons";
import styles from "./RootsCanvas.module.css";

export type Selection = { type: "node"; id: string } | { type: "edge"; id: string };

interface Props {
  /** What came in while the page was open. Its lines show it once. */
  arrived?: { rev: number; sigs: ReadonlySet<string> };
  graph: Graph;
  positions: Map<string, Point>;
  layout: LayoutOptions;
  /** Text drawn next to a node. */
  /** `twin` marks an address that can be mistaken for another one in view. */
  describe: (node: GNode) => { title: string; sub: string; twin?: boolean };
  /** Short text for an edge, shown while it is hovered or selected. */
  describeEdge: (edge: GEdge) => string;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
  /** Follow the transfers of a node (double click, or E on the keyboard). */
  onOpen: (nodeId: string) => void;
  /** Nodes whose history is being loaded. */
  busy: Set<string>;
  /** Width of a root for its edge, 0 to 1. */
  weightOf: (edge: GEdge) => number;
  /** Ambient mode: no panning, zooming or keyboard. */
  ambient?: boolean;
  label: string;
  /** Changing this value fits the whole network into view again. */
  fitKey?: number | string;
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
  box?: { x0: number; y0: number; x1: number; y1: number };
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** From this zoom up, labels carry their second line. */
const DETAIL = 0.62;
/** Below this zoom labels are left out, because neighbours would run into each other. */
const READS = 0.42;
/** From the middle of a small node to where its label begins, in pixels. */
const LABEL_GAP = 14;
/** A shortened address as the labels show it. */
const SHORT_ADDRESS = /^([1-9A-HJ-NP-Za-km-z]{4})…([1-9A-HJ-NP-Za-km-z]{4})$/;

/**
 * The widest a label is drawn, in pixels. On a narrow canvas labels are shorter, so that an address with
 * counterparties on both sides still fits the view at a size that reads.
 */
function labelMax(width: number, lo: LayoutOptions): number {
  const full = lo.labelWidth - 16;
  if (width <= 0) return full;
  return Math.min(full, Math.max(72, Math.floor((width - lo.reach * 1.15) / 2 - 22)));
}

function hashUnit(s: string): number {
  return (seedOf(s) % 10000) / 10000;
}

type Curve = [Point, Point, Point, Point];

function bez(c: Curve, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
}

function bezTangent(c: Curve, t: number): Point {
  const u = 1 - t;
  const x = 3 * u * u * (c[1].x - c[0].x) + 6 * u * t * (c[2].x - c[1].x) + 3 * t * t * (c[3].x - c[2].x);
  const y = 3 * u * u * (c[1].y - c[0].y) + 6 * u * t * (c[2].y - c[1].y) + 3 * t * t * (c[3].y - c[2].y);
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}

interface DrawnEdge {
  edge: GEdge;
  curve: Curve;
  /** Node at the trunk end (nearer the focus) and at the tip. */
  a: string;
  b: string;
  /** True when value flows from the trunk end to the tip. */
  outward: boolean;
  color: string;
  /** Drawn around the line, so it stays apart from what lies behind it. */
  casing: string;
  w0: number;
  w1: number;
  cross: boolean;
}

/** The outline of a focus, kept for as long as it is open. */
let outline: { id: string; shape: StoneShape } | null = null;
function shapeOf(id: string): StoneShape {
  if (outline?.id !== id) outline = { id, shape: stoneShape(seedOf(id)) };
  return outline.shape;
}

/** A root inside the stone: it leaves the crystal, bends early and reaches its address straight from the middle. */
function rootInStone(shape: StoneShape, core: number, to: Point, off: number): Curve {
  const theta = Math.atan2(to.y, to.x);
  // Roots leave the crystal closer together than they arrive.
  const side = to.x < 0 ? Math.PI : 0;
  const turn = Math.atan2(Math.sin(theta - side), Math.cos(theta - side));
  const start = side + turn * 0.62;
  const r = core * bandRadius(shape, 1, start);
  const far = Math.hypot(to.x, to.y);
  const nx = -Math.sin(theta) * off;
  const ny = Math.cos(theta) * off;
  return [
    { x: Math.cos(start) * r + nx * 0.5, y: Math.sin(start) * r + ny * 0.5 },
    { x: Math.cos(start) * (r + (far - r) * 0.42) + nx, y: Math.sin(start) * (r + (far - r) * 0.42) + ny },
    { x: Math.cos(theta) * (far - (far - r) * 0.42) + nx * 1.3, y: Math.sin(theta) * (far - (far - r) * 0.42) + ny * 1.3 },
    { x: to.x + nx * 0.3, y: to.y + ny * 0.3 },
  ];
}

export function RootsCanvas({
  graph,
  positions,
  layout,
  describe,
  describeEdge,
  selection,
  onSelect,
  onOpen,
  busy,
  weightOf,
  ambient = false,
  label,
  arrived,
  fitKey,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const groundRef = useRef<HTMLCanvasElement>(null);
  const [announce, setAnnounce] = useState("");

  // Everything the animation loop reads lives in one ref, so React renders never restart the loop.
  const live = useRef({
    graph,
    positions,
    layout,
    describe,
    describeEdge,
    selection,
    busy,
    weightOf,
      ambient,
    onSelect,
    onOpen,
  });
  useEffect(() => {
    live.current = { graph, positions, layout, describe, describeEdge, selection, busy, weightOf, ambient, onSelect, onOpen };
  });

  const state = useRef({
    cam: { x: 0, y: 0, z: 1 } as Camera,
    camFrom: null as Camera | null,
    camTo: null as Camera | null,
    camStart: 0,
    camDur: 0,
    size: { w: 0, h: 0 },
    born: new Map<string, number>(),
    /** Where each node is drawn right now. Eases towards its laid-out position. */
    shown: new Map<string, Point>(),
    lastFrame: 0,
    moving: false,
    hover: null as Selection | null,
    kbd: null as string | null,
    hits: [] as Hit[],
    edges: [] as DrawnEdge[],
    visible: true,
    reduced: false,
    /** The reader placed the view by hand. */
    userMoved: false,
    /** The camera went to a branch the reader opened, because the whole network no longer reads. */
    followed: false,
    needsFit: true,
    raf: 0,
    /** Starts the frame loop if it is asleep. Set by the loop itself. */
    wake: () => {},
    dirty: true,
    /** Asks for a redraw. The frame loop sleeps while there is nothing to draw, so this also wakes it. */
    redraw() {
      this.dirty = true;
      this.wake();
    },
    font: "system-ui, sans-serif",
    lastNodeCount: 0,
    /** The stone under the network. */
    stone: null as StoneGround | null,
    arrivals: new Arrivals(),
    arrivedRev: 0,
  });

  // --- the stone --------------------------------------------------------------

  /** The size of the stone that holds the counterparties of the focus. */
  const wantedStone = () => {
    const { graph: g, positions: pos, layout: lo } = live.current;
    return groundRadii({ core: lo.core, calm: 0, edge: focusRows(g, pos) });
  };

  /** Where the name of an address begins: at the rim of the stone for one that stands at its edge, at the address itself otherwise. */
  const anchorOf = (n: GNode | undefined, p: Point, rim: number): Point => {
    if (!n || n.depth !== 1 || n.expanded) return p;
    const theta = Math.atan2(p.y, p.x);
    const r = rim * bandRadius(shapeOf(live.current.graph.focus), 1, theta);
    return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
  };

  // --- camera ---------------------------------------------------------------

  /**
   * The box around the given nodes (or all of them) in world units, and the room their labels need on screen.
   * Labels are drawn at a fixed size, so their room is reserved in pixels, not in world units.
   * With air, nodes and labels get a margin of their own. Without, the frame holds exactly what is drawn.
   */
  const frameOf = (only: Set<string> | null, air: boolean) => {
    const s = state.current;
    const { positions: pos, layout: lo, ambient: amb, graph: g } = live.current;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let left = false;
    let right = false;
    const rim = wantedStone().rim;
    if (!only || only.has(g.focus)) {
      const reach = groundReach(shapeOf(g.focus), rim);
      x0 = y0 = -reach;
      x1 = y1 = reach;
    }
    for (const [id, at] of pos) {
      if (only && !only.has(id)) continue;
      const p = anchorOf(g.nodes.get(id), at, rim);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
      const n = g.nodes.get(id);
      if (!n || n.depth === 0 || n.expanded) continue;
      if (n.side === -1) left = true;
      else right = true;
    }
    if (x0 === Infinity) return null;
    // A side whose outermost nodes carry no label beside them ends with an opened address: its ring needs the room.
    const text = labelMax(s.size.w, lo);
    const side = (labelled: boolean) => (air ? { world: 44, px: (labelled ? lo.labelWidth : 0) + 20 } : labelled ? { world: 10, px: text + LABEL_GAP + 9 } : { world: 44, px: 12 });
    const l = side(left);
    const r = side(right);
    return { x0: x0 - l.world, x1: x1 + r.world, y0: y0 - 16, y1: y1 + 16, padL: l.px, padR: r.px, padY: amb ? 24 : 48 };
  };

  type Frame = NonNullable<ReturnType<typeof frameOf>>;

  /** The largest zoom at which the frame fits the view. */
  const zoomThatFits = (f: Frame): number => {
    const s = state.current;
    return Math.min((s.size.w - f.padL - f.padR) / (f.x1 - f.x0), (s.size.h - f.padY * 2) / (f.y1 - f.y0));
  };

  /**
   * Camera that shows the given nodes (or all of them) in the middle, with room for their labels.
   * Air around the picture is given up before detail: when the airy frame would cost the labels their
   * second line, the frame without air is used.
   */
  const cameraFor = (only: Set<string> | null): Camera | null => {
    const s = state.current;
    if (s.size.w === 0) return null;
    const airy = frameOf(only, true);
    const tight = frameOf(only, false);
    if (!airy || !tight) return null;
    const f = zoomThatFits(airy) >= DETAIL ? airy : tight;
    // A part of the network is never shown smaller than its labels read. The whole of it may be: that is the overview.
    const z = clamp(zoomThatFits(f), only ? READS : 0.22, live.current.ambient ? 1 : 1.3);
    return {
      z,
      x: f.padL + (s.size.w - f.padL - f.padR) / 2 - ((f.x0 + f.x1) / 2) * z,
      y: s.size.h / 2 - ((f.y0 + f.y1) / 2) * z,
    };
  };

  /**
   * The camera as it is, moved only as far as it takes to bring the given nodes and their labels into view.
   * It zooms out when they would not fit, and never in: what the reader was looking at stays where it was
   * whenever that is possible. Where they do not fit even then, their middle is shown.
   */
  const cameraToReveal = (ids: Set<string>): Camera | null => {
    const s = state.current;
    if (s.size.w === 0) return null;
    const airy = frameOf(ids, true);
    const tight = frameOf(ids, false);
    if (!airy || !tight) return null;
    const from = s.camTo ?? s.cam;
    // Out only as far as the nodes need, and never below the size at which labels read.
    const z = Math.min(from.z, Math.max(READS, zoomThatFits(tight)));
    const f = zoomThatFits(airy) >= z ? airy : tight;
    // Zoom about the middle of the view, then shift by what is still missing on each side.
    const k = z / from.z;
    let x = s.size.w / 2 - (s.size.w / 2 - from.x) * k;
    let y = s.size.h / 2 - (s.size.h / 2 - from.y) * k;
    const roomX = s.size.w - f.padL - f.padR;
    if ((f.x1 - f.x0) * z > roomX) x = f.padL + roomX / 2 - ((f.x0 + f.x1) / 2) * z;
    else {
      const leftEdge = f.x0 * z + x;
      const rightEdge = f.x1 * z + x;
      if (leftEdge < f.padL) x += f.padL - leftEdge;
      else if (rightEdge > s.size.w - f.padR) x -= rightEdge - (s.size.w - f.padR);
    }
    const roomY = s.size.h - f.padY * 2;
    if ((f.y1 - f.y0) * z > roomY) y = s.size.h / 2 - ((f.y0 + f.y1) / 2) * z;
    else {
      const top = f.y0 * z + y;
      const bottom = f.y1 * z + y;
      if (top < f.padY) y += f.padY - top;
      else if (bottom > s.size.h - f.padY) y -= bottom - (s.size.h - f.padY);
    }
    return { x, y, z };
  };

  const moveCamera = (target: Camera, animate: boolean) => {
    const s = state.current;
    if (animate && !s.reduced) {
      s.camFrom = { ...s.cam };
      s.camTo = target;
      s.camStart = performance.now();
      s.camDur = 680;
    } else {
      s.cam = target;
      s.camTo = null;
    }
    s.userMoved = false;
    state.current.redraw();
  };

  /**
   * The view the explorer chooses on its own: everything, as long as that reads. Otherwise the address in
   * focus with its ring, at a size that does.
   */
  const defaultCamera = (): Camera | null => {
    const all = cameraFor(null);
    const { graph: g, ambient: amb } = live.current;
    if (!all || all.z >= READS || amb) return all;
    const ring = new Set<string>([g.focus]);
    for (const n of g.nodes.values()) if (n.parent === g.focus) ring.add(n.id);
    return cameraFor(ring) ?? all;
  };

  /** Back to the explorer's own view. With everything set, the whole network is shown, however small. */
  const fitCamera = (animate: boolean, everything = false) => {
    const target = everything ? cameraFor(null) : defaultCamera();
    if (target) moveCamera(target, animate);
    state.current.followed = false;
  };

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const s = state.current;
    const px = cx ?? s.size.w / 2;
    const py = cy ?? s.size.h / 2;
    const z = clamp(s.cam.z * factor, 0.2, 2.6);
    const k = z / s.cam.z;
    s.cam = { z, x: px - (px - s.cam.x) * k, y: py - (py - s.cam.y) * k };
    s.camTo = null;
    s.userMoved = true;
    state.current.redraw();
  };

  // --- react to data changes ------------------------------------------------

  useEffect(() => {
    const s = state.current;
    const now = performance.now();
    // New nodes grow in, one after the other, nearest the focus first.
    const fresh: GNode[] = [];
    for (const n of graph.nodes.values()) if (!s.born.has(n.id)) fresh.push(n);
    let removed = 0;
    for (const id of [...s.born.keys()]) {
      if (graph.nodes.has(id)) continue;
      s.born.delete(id);
      removed += 1;
    }
    fresh.sort((a, b) => a.depth - b.depth || Math.abs(positions.get(a.id)?.y ?? 0) - Math.abs(positions.get(b.id)?.y ?? 0));
    const first = s.born.size === 0;
    fresh.forEach((n, i) => s.born.set(n.id, now + (first ? 120 : 0) + Math.min(i, 30) * 38));

    // The stone grows until every counterparty of the focus stands on it.
    s.stone ??= new StoneGround();
    s.stone.aim(wantedStone(), now + (first ? 60 : 0));

    if (fresh.length > 0 || s.needsFit) {
      // Fit when the picture first appears, and when new nodes would land out of view.
      const first = s.needsFit || s.lastNodeCount <= 1;
      let offscreen = first;
      if (!offscreen) {
        // A node counts as in view only with its label, which stands beside it at a fixed size on screen.
        const label = labelMax(s.size.w, layout) + LABEL_GAP + 8;
        const rim = wantedStone().rim;
        for (const n of fresh) {
          const at = positions.get(n.id);
          if (!at) continue;
          const p = anchorOf(n, at, rim);
          const sx = p.x * s.cam.z + s.cam.x;
          const sy = p.y * s.cam.z + s.cam.y;
          const labelled = n.depth !== 0 && !n.expanded;
          const roomLeft = labelled && n.side === -1 ? label : 60;
          const roomRight = labelled && n.side !== -1 ? label : 60;
          if (sx < roomLeft - 1 || sx > s.size.w - roomRight + 1 || sy < 30 || sy > s.size.h - 30) {
            offscreen = true;
            break;
          }
        }
      }
      if (offscreen && s.size.w > 0) {
        const all = cameraFor(null);
        // More of the address in focus (another page of its history), or a branch the reader opened?
        const ofFocus = fresh.every((n) => n.parent === graph.focus);
        const byHand = s.userMoved && !first;
        const placed = byHand || (s.followed && !first);
        if (first || fresh.length === 0 || (ofFocus && !placed)) {
          fitCamera(!first);
        } else if (ofFocus) {
          // The view rests on a branch, or the reader placed it. Pages that arrive on their own do not take it away.
        } else if (all && all.z >= READS && !placed) {
          // Showing everything is the rule for as long as everything reads.
          moveCamera(all, true);
        } else {
          // Otherwise the new branch is brought into view, and the view stays with it.
          const ids = new Set<string>();
          for (const n of fresh) {
            ids.add(n.id);
            if (n.parent) ids.add(n.parent);
          }
          const target = cameraToReveal(ids);
          if (target) moveCamera(target, true);
          s.userMoved = byHand;
          s.followed = !byHand;
        }
        s.needsFit = false;
      }
    } else if (removed > 0 && !s.userMoved && s.size.w > 0) {
      // A branch was folded back or filtered away: return to the whole network, if it reads at that size.
      const all = cameraFor(null);
      if (all && all.z >= READS) fitCamera(true);
    }
    s.lastNodeCount = graph.nodes.size;
    state.current.redraw();
    // The camera helpers read refs only, so they are not inputs of this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, positions, layout]);

  useEffect(() => {
    if (fitKey === undefined) return;
    fitCamera(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useEffect(() => {
    state.current.redraw();
  }, [selection, busy, describe]);

  // Each line that just carried something new shows it once, the newest last.
  useEffect(() => {
    const s = state.current;
    if (!arrived || arrived.rev === s.arrivedRev) return;
    s.arrivedRev = arrived.rev;
    s.arrivals.add(arrivedLines(graph.edges.values(), arrived.sigs), performance.now());
    s.redraw();
  }, [arrived, graph]);

  // --- drawing --------------------------------------------------------------

  const nodeRadius = (n: GNode, maxTx: number): number => {
    if (n.depth === 0) return live.current.layout.core;
    if (n.expanded) return 17;
    if (n.kind === "more") return 9;
    return 4.2 + 5.2 * Math.sqrt(Math.min(1, n.txCount / Math.max(1, maxTx)));
  };

  function draw(ctx: CanvasRenderingContext2D, now: number) {
    const s = state.current;
    const L = live.current;
    const { graph: g } = L;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { w, h } = s.size;

    if (s.camTo && s.camFrom) {
      const t = clamp((now - s.camStart) / s.camDur, 0, 1);
      const e = easeOut(t);
      s.cam = {
        x: s.camFrom.x + (s.camTo.x - s.camFrom.x) * e,
        y: s.camFrom.y + (s.camTo.y - s.camFrom.y) * e,
        z: s.camFrom.z + (s.camTo.z - s.camFrom.z) * e,
      };
      if (t >= 1) s.camTo = null;
    }
    const cam = s.cam;

    // Nodes glide to a new place when the layout is rebalanced, instead of jumping.
    const dt = s.lastFrame ? Math.min(64, now - s.lastFrame) : 16;
    s.lastFrame = now;
    const ease = s.reduced ? 1 : 1 - Math.exp(-dt / 130);
    let moving = false;
    for (const [id, target] of L.positions) {
      const cur = s.shown.get(id);
      if (!cur) {
        s.shown.set(id, { x: target.x, y: target.y });
        continue;
      }
      const dx = target.x - cur.x;
      const dy = target.y - cur.y;
      if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) {
        cur.x = target.x;
        cur.y = target.y;
      } else {
        cur.x += dx * ease;
        cur.y += dy * ease;
        moving = true;
      }
    }
    for (const id of [...s.shown.keys()]) if (!L.positions.has(id)) s.shown.delete(id);
    const pos = s.shown;

    // --- the stone ---
    const shape = shapeOf(g.focus);
    const seed = seedOf(g.focus);
    if (s.stone?.step(now, seed, s.reduced)) moving = true;
    const plain = s.stone?.paint({ w, h, dpr, cam, shape, seed }, now, s.reduced) === false;
    const rim = s.stone?.now?.rim ?? 0;
    const unit = L.layout.core / 46;
    s.moving = moving;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const grown = (id: string): number => {
      if (s.reduced) return 1;
      const b = s.born.get(id);
      if (b === undefined) return 1;
      return easeOut(clamp((now - b) / 820, 0, 1));
    };

    let maxTx = 1;
    for (const n of g.nodes.values()) if (n.depth > 0 && n.kind !== "more") maxTx = Math.max(maxTx, n.txCount);

    // What is emphasised: the hovered or selected thing and its direct surroundings.
    const focusOn = s.hover ?? L.selection ?? (s.kbd ? ({ type: "node", id: s.kbd } as Selection) : null);
    let litNodes: Set<string> | null = null;
    let litEdges: Set<string> | null = null;
    if (focusOn) {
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

    // Hovering dims the rest strongly for a moment. A standing selection only lowers it a little,
    // so the picture stays readable while a panel is open.
    const dimEdge = s.hover ? 0.16 : 0.5;
    const dimNode = s.hover ? 0.3 : 0.66;

    // --- edges ---
    const drawn: DrawnEdge[] = [];
    const pairSeen = new Map<string, number>();
    for (const e of g.edges.values()) {
      const from = g.nodes.get(e.from);
      const to = g.nodes.get(e.to);
      const pf = pos.get(e.from);
      const pt = pos.get(e.to);
      if (!from || !to || !pf || !pt) continue;
      let a: GNode;
      let b: GNode;
      let outward: boolean;
      let cross = false;
      if (to.parent === from.id) {
        a = from;
        b = to;
        outward = true;
      } else if (from.parent === to.id) {
        a = to;
        b = from;
        outward = false;
      } else {
        a = from;
        b = to;
        outward = true;
        cross = true;
      }
      const pa = pos.get(a.id)!;
      const pb = pos.get(b.id)!;
      const dx = pb.x - pa.x;
      const pairKey = a.id < b.id ? a.id + b.id : b.id + a.id;
      const nth = pairSeen.get(pairKey) ?? 0;
      pairSeen.set(pairKey, nth + 1);
      // A pair with transfers in both directions gets two roots side by side.
      const hasTwin = nth > 0 || g.edges.has(`${e.to}>${e.from}`);
      const off = hasTwin ? (nth === 0 ? -6 : 6) : 0;
      const fromFocus = a.depth === 0 && !cross;
      const curve: Curve = fromFocus
        ? rootInStone(shape, L.layout.core, pb, off * unit * 0.8)
        : cross
        ? [pa, { x: pa.x + dx * 0.25, y: pa.y + (pb.y - pa.y) * 0.5 - 40 }, { x: pb.x - dx * 0.25, y: pb.y - (pb.y - pa.y) * 0.5 - 40 }, pb]
        : [
            { x: pa.x, y: pa.y + off * 0.4 },
            { x: pa.x + dx * 0.5, y: pa.y + off },
            { x: pb.x - dx * 0.42, y: pb.y + off * 1.6 },
            { x: pb.x, y: pb.y + off * 0.5 },
          ];
      const weight = clamp(L.weightOf(e), 0, 1);
      const base = cross ? 1.1 : 1.6 + 7.6 * weight;
      // Green is value that arrived at the address a branch hangs on, red is value that left it.
      // On the stone the lines are light, beside it dark.
      const inside = cross ? a.depth <= 1 && b.depth <= 1 : fromFocus;
      const on = inside ? STONE : GROUND;
      const color: string = b.kind === "burned" ? on.burn : cross ? on.soft : outward ? on.sell : on.buy;
      drawn.push({ edge: e, curve, a: a.id, b: b.id, outward, color, casing: on.plate, w0: base, w1: Math.max(1.1, base * 0.4), cross });
    }
    // Thin roots first, so the heavy ones lie on top.
    drawn.sort((x, y) => Number(y.cross) - Number(x.cross) || x.w0 - y.w0);
    s.edges = drawn;

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.z, cam.z);

    // Without a graphics card the stone is drawn here, as plain bands.
    if (plain) s.stone?.paintPlain(ctx, shape);

    const SEG = 26;
    for (const d of drawn) {
      const p = Math.min(grown(d.b), grown(d.a) >= 1 ? 1 : grown(d.a));
      if (p <= 0.001) continue;
      const lit = !litEdges || litEdges.has(d.edge.id);
      const emphasised = !!litEdges && litEdges.has(d.edge.id);
      const strength = lit ? (emphasised ? 1 : 0.78) : dimEdge;
      const left: Point[] = [];
      const right: Point[] = [];
      const steps = Math.max(2, Math.ceil(SEG * p));
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * p;
        const pt = bez(d.curve, t);
        const tan = bezTangent(d.curve, t);
        const hw = (d.w0 + (d.w1 - d.w0) * Math.pow(t, 0.8)) / 2;
        left.push({ x: pt.x - tan.y * hw, y: pt.y + tan.x * hw });
        right.push({ x: pt.x + tan.y * hw, y: pt.y - tan.x * hw });
      }
      const grad = ctx.createLinearGradient(d.curve[0].x, d.curve[0].y, d.curve[3].x, d.curve[3].y);
      grad.addColorStop(0, alpha(d.color, (d.cross ? 0.6 : 0.95) * strength));
      grad.addColorStop(1, alpha(d.color, (d.cross ? 0.5 : 0.82) * strength));
      ctx.beginPath();
      ctx.moveTo(left[0].x, left[0].y);
      for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
      for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
      ctx.closePath();
      ctx.strokeStyle = alpha(d.casing, 0.8 * strength);
      ctx.lineWidth = 2.6 * unit;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.fillStyle = grad;
      ctx.fill();

      if (p >= 1 && lit) {
        if (s.reduced) {
          // A still arrowhead says which way the value went.
          const t = 0.56;
          const pt = bez(d.curve, t);
          const tan = bezTangent(d.curve, t);
          const dir = d.outward ? 1 : -1;
          const size = Math.max(4.5, d.w0 * 0.9);
          ctx.beginPath();
          ctx.moveTo(pt.x + tan.x * size * dir, pt.y + tan.y * size * dir);
          ctx.lineTo(pt.x - tan.x * size * 0.6 * dir - tan.y * size * 0.7, pt.y - tan.y * size * 0.6 * dir + tan.x * size * 0.7);
          ctx.lineTo(pt.x - tan.x * size * 0.6 * dir + tan.y * size * 0.7, pt.y - tan.y * size * 0.6 * dir - tan.x * size * 0.7);
          ctx.closePath();
          ctx.fillStyle = alpha(d.color, 0.95 * strength);
          ctx.fill();
        } else {
          // Beads travelling along the root in the direction of the transfer.
          const count = Math.min(3, 1 + Math.floor(Math.log2(Math.max(1, d.edge.movements.length))));
          const phase = hashUnit(d.edge.id);
          const speed = 0.17 + phase * 0.07;
          for (let k = 0; k < count; k++) {
            const u = (now / 1000) * speed + phase + k / count;
            const travel = u - Math.floor(u);
            const t = d.outward ? travel : 1 - travel;
            const pt = bez(d.curve, t);
            const hw = (d.w0 + (d.w1 - d.w0) * Math.pow(t, 0.8)) / 2;
            const fade = Math.min(1, Math.sin(Math.PI * travel) * 1.7);
              // A pale pearl inside the root. Where the root is thinner than the pearl, the pearl gets
              // a rim in the root's colour and reads as a bead on a thread.
              const r = Math.max(2.1, hw * 0.58);
              if (r > hw - 0.9) {
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, r + 1.15, 0, Math.PI * 2);
                ctx.fillStyle = alpha(d.color, fade * strength);
                ctx.fill();
              }
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
              ctx.fillStyle = alpha(GROUND.pearl, fade * strength);
              ctx.fill();
          }
        }
      }
    }

    // --- what just came in ---
    if (s.arrivals.tidy(now)) {
      s.moving = true;
      for (const d of drawn) {
        const age = s.arrivals.age(d.edge.id, now);
        if (age !== null) drawArrival(ctx, (t) => bez(d.curve, d.outward ? t : 1 - t), d.color, unit, age, s.reduced);
      }
    }

    // --- nodes ---
    const hits: Hit[] = [];
    const labels: { n: GNode; sx: number; sy: number; r: number; lit: boolean; strong: boolean }[] = [];
    for (const n of g.nodes.values()) {
      const p = pos.get(n.id);
      if (!p) continue;
      const gp = grown(n.id);
      const appear = n.depth === 0 ? easeOut(clamp(gp * 1.4, 0, 1)) : clamp((gp - 0.72) / 0.28, 0, 1);
      if (appear <= 0) continue;
      const r = nodeRadius(n, maxTx);
      const lit = !litNodes || litNodes.has(n.id);
      const strong = !!focusOn && focusOn.type === "node" && focusOn.id === n.id;
      const a = (lit ? 1 : dimNode) * appear;
      const scale = 0.6 + 0.4 * appear;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = a;

      // What stands on the stone is light, what stands beside it dark.
      const onStone = n.depth <= 1;
      const on = onStone ? STONE : GROUND;
      const mark = onStone ? STONE.label : GROUND.ink;
      if (n.depth === 0) {
        // The crystal is part of the stone.
      } else if (n.expanded) drawStone(ctx, n, r, now, s.reduced);
      else drawDot(ctx, n, r, mark, on, !!L.describe(n).twin);

      if (L.busy.has(n.id)) {
        // Reading this address: a short arc circles the node.
        const turn = s.reduced ? 0 : (now / 900) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, n.depth === 0 ? r * 1.12 + 6 : r + 6, turn * Math.PI * 2, turn * Math.PI * 2 + Math.PI * 0.9);
        ctx.strokeStyle = alpha(mark, 0.95);
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      const selected = L.selection?.type === "node" && L.selection.id === n.id;
      if (selected || s.kbd === n.id) {
        // A solid ring marks the selection, a dashed one the keyboard position.
        ctx.beginPath();
        ctx.arc(0, 0, n.depth === 0 ? r * 1.12 + 6 : r + 5.5, 0, Math.PI * 2);
        if (!selected) ctx.setLineDash([3.5, 3]);
        ctx.strokeStyle = alpha(mark, 0.95);
        ctx.lineWidth = 1.5 / Math.max(0.6, cam.z);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      const sx = p.x * cam.z + cam.x;
      const sy = p.y * cam.z + cam.y;
      hits.push({ id: n.id, x: sx, y: sy, r: Math.max(13, r * cam.z + 5) });
      labels.push({ n, sx, sy, r: r * cam.z, lit, strong });
    }
    ctx.restore();

    // --- labels, in screen space so they stay one size ---
    const maxLabel = labelMax(w, L.layout);
    const clip = (text: string, room = maxLabel): string => {
      if (ctx.measureText(text).width <= room) return text;
      // A shortened address stays one: it gives up a character at each end, not its tail.
      const address = SHORT_ADDRESS.exec(text);
      if (address) {
        for (const [head, tail] of [
          [4, 3],
          [3, 3],
        ]) {
          const shorter = `${address[1].slice(0, head)}…${address[2].slice(-tail)}`;
          if (ctx.measureText(shorter).width <= room) return shorter;
        }
      }
      // Everything else keeps both ends. Where names share a beginning, the end tells them apart.
      let head = Math.ceil(text.length / 2);
      let tail = text.length - head;
      while (head + tail > 2) {
        if (head > tail) head -= 1;
        else tail -= 1;
        const shorter = `${text.slice(0, head).trimEnd()}…${text.slice(text.length - tail).trimStart()}`;
        if (ctx.measureText(shorter).width <= room) return shorter;
      }
      return "…";
    };
    const showAll = cam.z >= READS;
    const showSub = cam.z >= DETAIL;
    ctx.textBaseline = "middle";
    // Names of opened addresses first. They stand under the node on a plate, and labels beside other nodes give way to them.
    const plates: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const beside: typeof labels = [];
    for (const item of labels) {
      const { n, sx, sy, r, lit, strong } = item;
      if (n.depth !== 0 && !n.expanded) {
        beside.push(item);
        continue;
      }
      const a = clamp((grown(n.id) - 0.8) / 0.2, 0, 1) * (lit ? 1 : dimNode);
      if (a <= 0) continue;
      if (!showAll && !strong && n.depth !== 0) continue;
      // Opened addresses have roots on both sides, so their name goes underneath, where it also has more room.
      ctx.textAlign = "center";
      ctx.font = `500 12.5px ${s.font}`;
      const shown = clip(L.describe(n).title, Math.min(L.layout.labelWidth - 16, maxLabel * 1.4));
      const tw = ctx.measureText(shown).width;
      const ly = sy + (n.depth === 0 ? r * 1.14 : r) + 16;
      const plate = { x0: sx - tw / 2 - 6, y0: ly - 10, x1: sx + tw / 2 + 6, y1: ly + 10 };
      plates.push(plate);
      // A plate in the colour of the surface keeps the name readable where roots pass behind it.
      const onStone = n.depth <= 1;
      ctx.fillStyle = alpha(onStone ? STONE.plate : GROUND.plate, 0.86 * a);
      ctx.fillRect(plate.x0, plate.y0, plate.x1 - plate.x0, plate.y1 - plate.y0);
      ctx.fillStyle = alpha(onStone ? STONE.label : GROUND.ink, a);
      ctx.fillText(shown, sx, ly);
    }
    // Names at the edge stand at the height where their line leaves the stone. Where two would lie on each other they move apart.
    const heights = new Map<string, number>();
    for (const side of [-1, 1]) {
      const rows = beside.filter(({ n, strong }) => rim > 0 && n.depth === 1 && n.side === side && (showAll || strong));
      const room = showSub ? 31 : 17;
      const spread = spreadRows(rows.map(({ n }) => ({ at: anchorOf(n, pos.get(n.id)!, rim).y * cam.z + cam.y, room })));
      rows.forEach(({ n }, i) => heights.set(n.id, spread[i]));
    }
    /** How far the outline of the stone reaches to one side at a height, both in units of the map. */
    const edgeAt = (y: number, dir: number): number => {
      const outline = shapeOf(L.graph.focus);
      let theta = 0;
      for (let i = 0; i < 6; i++) {
        const up = Math.asin(clamp(y / (rim * bandRadius(outline, 1, theta)), -1, 1));
        theta = dir === 1 ? up : Math.PI - up;
      }
      return Math.cos(theta) * rim * bandRadius(outline, 1, theta);
    };
    for (const { n, sx, sy, r, lit, strong } of beside) {
      const a = clamp((grown(n.id) - 0.8) / 0.2, 0, 1) * (lit ? 1 : dimNode);
      if (a <= 0) continue;
      if (!showAll && !strong) continue;
      const { title, sub } = L.describe(n);
      const hit = hits.find((x) => x.id === n.id)!;
      const dir = n.side;
      // An address at the edge has its name outside the stone, at the end of a short line over the rim.
      const at = pos.get(n.id)!;
      const edge = n.depth === 1 && rim > 0;
      const anchor = edge ? anchorOf(n, at, rim) : at;
      const home = anchor.y * cam.z + cam.y;
      const ay = edge ? (heights.get(n.id) ?? home) : home;
      const ax = (Math.abs(ay - home) > 0.5 ? edgeAt((ay - cam.y) / cam.z, dir) : anchor.x) * cam.z + cam.x;
      const tx = edge ? ax + dir * 11 : sx + dir * (r + LABEL_GAP - 5);
      const twoLines = (showSub || strong) && !!sub;
      ctx.font = `500 12.5px ${s.font}`;
      const shownTitle = clip(title);
      const tw = ctx.measureText(shownTitle).width;
      ctx.font = `11.5px ${s.font}`;
      const shownSub = twoLines ? clip(sub) : "";
      const width = Math.max(tw, twoLines ? ctx.measureText(shownSub).width : 0);
      const x0 = dir === 1 ? tx : tx - width;
      const half = twoLines ? 15 : 8;
      // The selected and the hovered node keep their label: it is drawn over the plate.
      if (!strong && plates.some((p) => x0 < p.x1 && x0 + width > p.x0 && ay - half < p.y1 && ay + half > p.y0)) continue;
      if (edge) {
        const far = Math.hypot(ax - sx, ay - sy) || 1;
        const ux = (ax - sx) / far;
        const uy = (ay - sy) / far;
        for (const [colour, width] of [
          [STONE.plate, 3],
          [STONE.label, 1.2],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(sx + ux * (r + 3), sy + uy * (r + 3));
          ctx.lineTo(ax + ux * 5, ay + uy * 5);
          ctx.strokeStyle = alpha(colour, 0.85 * a);
          ctx.lineWidth = width;
          ctx.stroke();
        }
      }
      ctx.textAlign = dir === 1 ? "left" : "right";
      ctx.font = `500 12.5px ${s.font}`;
      // A rim in the colour of the ground keeps the name readable where the lines of an opened address pass behind it.
      ctx.lineWidth = 4;
      ctx.strokeStyle = alpha(GROUND.plate, 0.9 * a);
      ctx.strokeText(shownTitle, tx, twoLines ? ay - 7 : ay);
      ctx.fillStyle = alpha(n.kind === "burned" ? GROUND.burn : GROUND.ink, a);
      ctx.fillText(shownTitle, tx, twoLines ? ay - 7 : ay);
      if (twoLines) {
        ctx.font = `11.5px ${s.font}`;
        ctx.fillStyle = alpha(GROUND.soft, a);
        ctx.fillText(shownSub, tx, ay + 8);
      }
      hit.box = dir === 1 ? { x0: sx - 8, y0: Math.min(sy, ay) - 16, x1: tx + width + 6, y1: Math.max(sy, ay) + 16 } : { x0: tx - width - 6, y0: Math.min(sy, ay) - 16, x1: sx + 8, y1: Math.max(sy, ay) + 16 };
    }

    // --- a note on the hovered or selected edge ---
    if (focusOn?.type === "edge") {
      const d = drawn.find((x) => x.edge.id === focusOn.id);
      if (d) {
        const mid = bez(d.curve, 0.5);
        const text = L.describeEdge(d.edge);
        ctx.font = `500 12px ${s.font}`;
        ctx.textAlign = "center";
        const tw = ctx.measureText(text).width;
        const x = clamp(mid.x * cam.z + cam.x, tw / 2 + 14, w - tw / 2 - 14);
        const y = clamp(mid.y * cam.z + cam.y - 20, 16, h - 16);
        // The note is lighter than anything around it, so it reads as a tag and not as part of the drawing.
        ctx.fillStyle = STONE.label;
        ctx.fillRect(x - tw / 2 - 10, y - 13, tw + 20, 26);
        ctx.fillStyle = STONE.plate;
        ctx.fillText(text, x, y + 0.5);
      }
    }
    s.hits = hits;
  }

  /** An address the reader opened is a small stone of its own: rind, two bright bands and a dark core. */
  function drawStone(ctx: CanvasRenderingContext2D, n: GNode, r: number, now: number, reduced: boolean) {
    const own = stoneShape(seedOf(n.id));
    // The bands sway a little against each other.
    const sway = (i: number) => (reduced ? 0 : Math.sin(now / 2600 + i * 1.3) * 0.04);
    [
      [1.12, STONE_COLOURS.dark[0]],
      [1, STONE_COLOURS.rind[0]],
      [0.86, STONE_COLOURS.glow[4]],
      [0.7, STONE_COLOURS.pale[0]],
      [0.56, STONE_COLOURS.glow[2]],
      [0.36, STONE_COLOURS.dark[1]],
    ].forEach(([t, colour], i) => {
      const c = Math.cos(sway(i));
      const sn = Math.sin(sway(i));
      ctx.beginPath();
      bandPoints(own, 1, 0, 0, r * (t as number), 40).forEach(([x, y], k) => {
        if (k === 0) ctx.moveTo(x * c - y * sn, x * sn + y * c);
        else ctx.lineTo(x * c - y * sn, x * sn + y * c);
      });
      ctx.closePath();
      ctx.fillStyle = colour as string;
      ctx.fill();
    });
  }

  function drawDot(ctx: CanvasRenderingContext2D, n: GNode, r: number, ink: string, on: { plate: string; soft: string; burn: string }, twin = false) {
    if (twin) {
      // A second outline behind the node: its short form is the same as another address in view.
      const k = Math.max(3.4, r * 0.8);
      ctx.beginPath();
      ctx.arc(k, -k, r, 0, Math.PI * 2);
      ctx.fillStyle = on.plate;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r + 1.6, 0, Math.PI * 2);
      ctx.fillStyle = on.plate;
      ctx.fill();
    }
    ctx.lineWidth = 1.5;
    switch (n.kind) {
      case "wallet":
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();
        break;
      case "burned":
        ctx.beginPath();
        ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
        ctx.strokeStyle = alpha(on.burn, 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(3, r - 1), 0, Math.PI * 2);
        ctx.fillStyle = on.burn;
        ctx.fill();
        break;
      case "minted":
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = on.plate;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.fillStyle = ink;
        ctx.fill();
        break;
      case "program":
      case "program-account":
      case "pda":
      case "token-account":
      case "mint": {
        // Accounts a program controls are drawn as squares, so they never pass for a person's wallet.
        const k = r * 0.9;
        ctx.beginPath();
        ctx.rect(-k, -k, k * 2, k * 2);
        if (n.kind === "program") {
          ctx.fillStyle = ink;
          ctx.fill();
        } else {
          ctx.fillStyle = on.plate;
          ctx.fill();
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        break;
      }
      case "more":
        ctx.beginPath();
        ctx.rect(-r - 4, -r + 1, (r + 4) * 2, (r - 1) * 2);
        ctx.fillStyle = alpha(ink, 0.16);
        ctx.fill();
        ctx.fillStyle = ink;
        for (const dx of [-5, 0, 5]) {
          ctx.beginPath();
          ctx.arc(dx, 0, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case "unattributed":
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = on.plate;
        ctx.fill();
        ctx.setLineDash([2.5, 2.5]);
        ctx.strokeStyle = on.soft;
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      default:
        // An address with no account on chain today is an open ring. One whose kind could not be read is a fainter ring.
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = on.plate;
        ctx.fill();
        if (n.kind !== "unfunded") ctx.lineWidth = 1;
        ctx.strokeStyle = n.kind === "unfunded" ? ink : on.soft;
        ctx.stroke();
    }
  }

  // --- main loop ------------------------------------------------------------
  // It stands below the drawing code it calls. Everything it reads is in refs, so it starts once and never restarts.

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    const s = state.current;
    s.font = getComputedStyle(wrap).fontFamily || s.font;
    const stone = (s.stone ??= new StoneGround());
    stone.attach(groundRef.current!);

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMq = () => {
      s.reduced = mq.matches;
      state.current.redraw();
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
      if (changed && (!s.userMoved || s.needsFit)) {
        fitCamera(false);
        s.needsFit = false;
      }
      state.current.redraw();
    });
    ro.observe(wrap);

    const io = new IntersectionObserver(([entry]) => {
      s.visible = entry.isIntersecting;
      state.current.redraw();
    });
    io.observe(wrap);
    const onVis = () => {
      state.current.redraw();
    };
    document.addEventListener("visibilitychange", onVis);

    // The loop asks for the next frame only while something moves. Out of sight, with the tab in the
    // background, and at rest under reduced motion it sleeps until redraw() wakes it.
    const frame = (now: number) => {
      s.raf = 0;
      if (!s.visible || document.hidden) return;
      if (!s.reduced || s.camTo !== null || s.moving || s.dirty) {
        s.dirty = false;
        draw(ctx, now);
      }
      if (!s.reduced || s.camTo !== null || s.moving || s.dirty) s.wake();
    };
    s.wake = () => {
      if (!s.raf) s.raf = requestAnimationFrame(frame);
    };
    s.wake();

    return () => {
      stone.detach();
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

  const pick = (x: number, y: number): Selection | null => {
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
    // Edges: nearest sampled point within reach.
    const wx = (x - s.cam.x) / s.cam.z;
    const wy = (y - s.cam.y) / s.cam.z;
    let edge: DrawnEdge | null = null;
    let edgeD = 9 / s.cam.z;
    for (const d of s.edges) {
      for (let i = 1; i < 20; i++) {
        const p = bez(d.curve, i / 20);
        const dist = Math.hypot(p.x - wx, p.y - wy) - d.w0 / 2;
        if (dist < edgeD) {
          edgeD = dist;
          edge = d;
        }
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

    const setHover = (next: Selection | null) => {
      const cur = s.hover;
      if (cur?.type === next?.type && cur?.id === next?.id) return;
      s.hover = next;
      state.current.redraw();
      canvas.style.cursor = next ? "pointer" : live.current.ambient ? "default" : "grab";
    };

    const onDown = (e: PointerEvent) => {
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (live.current.ambient) return;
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
        const z = clamp((pinch.z * dist) / pinch.dist, 0.2, 2.6);
        const k = z / s.cam.z;
        s.cam = { z, x: cx - (cx - s.cam.x) * k, y: cy - (cy - s.cam.y) * k };
        s.camTo = null;
        s.userMoved = true;
        state.current.redraw();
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
          state.current.redraw();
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
      canvas.style.cursor = s.hover ? "pointer" : live.current.ambient ? "default" : "grab";
      if (wasDrag || live.current.ambient) return;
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
      if (live.current.ambient || !(e.ctrlKey || e.metaKey)) return;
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
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (ambient) return;
    const s = state.current;
    const L = live.current;
    const current = s.kbd && L.graph.nodes.has(s.kbd) ? s.kbd : L.selection?.type === "node" ? L.selection.id : L.graph.focus;
    const from = L.positions.get(current);
    const move = (dx: number, dy: number) => {
      if (!from) return;
      let best: string | null = null;
      let bestScore = Infinity;
      for (const [id, p] of L.positions) {
        if (id === current || !L.graph.nodes.has(id)) continue;
        const vx = p.x - from.x;
        const vy = p.y - from.y;
        const along = vx * dx + vy * dy;
        if (along <= 1) continue;
        const across = Math.abs(vx * dy - vy * dx);
        const score = along + across * (dx !== 0 ? 2.4 : 1.2);
        if (score < bestScore) {
          bestScore = score;
          best = id;
        }
      }
      if (best) {
        s.kbd = best;
        state.current.redraw();
        // The view follows the keyboard, as far as it takes to show the node with its label.
        const target = cameraToReveal(new Set([best]));
        const cam = s.camTo ?? s.cam;
        if (target && (Math.abs(target.x - cam.x) > 1 || Math.abs(target.y - cam.y) > 1 || target.z !== cam.z)) {
          moveCamera(target, true);
          s.userMoved = true;
        }
        const n = L.graph.nodes.get(best)!;
        const d = L.describe(n);
        setAnnounce(`${d.title}${d.sub ? ", " + d.sub : ""}`);
      }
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
        state.current.redraw();
        break;
      case "e":
      case "E":
        if (current && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          L.onOpen(s.kbd ?? current);
        }
        break;
      case "Escape":
        s.kbd = null;
        state.current.redraw();
        L.onSelect(null);
        break;
      case "+":
      case "=":
        zoomAt(1.25);
        break;
      case "-":
        zoomAt(0.8);
        break;
      case "0":
        fitCamera(true, true);
        break;
    }
  };

  return (
    <div ref={wrapRef} className={ambient ? `${styles.wrap} ${styles.ambient}` : styles.wrap}>
      <canvas ref={groundRef} className={styles.stone} aria-hidden="true" />
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label={label}
        tabIndex={ambient ? -1 : 0}
        onKeyDown={onKeyDown}
        onBlur={() => {
          state.current.kbd = null;
          state.current.redraw();
        }}
      />
      {!ambient && (
        <>
          <div className={styles.zoom}>
            <button type="button" onClick={() => zoomAt(1.25)} aria-label="Zoom in">
              <IconPlus />
            </button>
            <button type="button" onClick={() => zoomAt(0.8)} aria-label="Zoom out">
              <IconMinus />
            </button>
            <button type="button" onClick={() => fitCamera(true, true)} aria-label="Fit the network to the view">
              <IconFit />
            </button>
          </div>
          <p className="visually-hidden" aria-live="polite">
            {announce}
          </p>
        </>
      )}
    </div>
  );
}
