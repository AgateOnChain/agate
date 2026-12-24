"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { bandPoints, EMBLEM_BANDS, EMBLEM_SHAPE, mulberry32, smoothPath, stoneShape, type StoneShape } from "@/lib/agate/shape";
import styles from "./RootField.module.css";

/*
 * The closing picture: a stone, and roots growing out of it. A click anywhere
 * in the field sets down another stone, and its roots grow toward the pointer.
 *
 * It is decoration and says nothing the page does not say in words. With reduced
 * motion every network is drawn fully grown at once. Nothing runs while the
 * field is off screen, and nothing runs once every root has stopped growing.
 */

const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const motionReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Tip {
  x: number;
  y: number;
  /** Heading, radians. */
  a: number;
  /** The direction it set out in. It wanders around this and never turns back on itself. */
  home: number;
  /** Width, px. */
  w: number;
  /** Width it loses per px, so it ends as a hair. */
  taper: number;
  /** How fast the heading is turning. */
  curl: number;
  /** Length it may still grow, px. */
  left: number;
  /** Length grown this frame that is not a whole step yet. */
  acc: number;
}

interface Net {
  x: number;
  y: number;
  rand: () => number;
  tips: Tip[];
  /** Finished segments, one path per width. */
  paths: Path2D[];
  segments: number;
  tipsMade: number;
  plate: Path2D;
  bands: Path2D[];
  radius: number;
  born: number;
  /** When it started to fade out, or null. */
  leaving: number | null;
}

const WIDTHS = [0.5, 0.75, 1.05, 1.4, 1.8, 2.3, 2.9, 3.6];
const bucket = (w: number) => {
  let best = 0;
  for (let i = 1; i < WIDTHS.length; i++) if (Math.abs(WIDTHS[i] - w) < Math.abs(WIDTHS[best] - w)) best = i;
  return best;
};

const STEP = 3; // px a root grows per simulated step
const SPEED = 78; // px per second
const MAX_TIPS = 150;
const MAX_SEGMENTS = 3200;
const THIN = 0.42; // a root this fine has ended
const MAX_NETS = 5;
const REACH = 240; // how far the pointer pulls at growing tips, px
const FADE = 700;

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function stonePaths(shape: StoneShape, radius: number) {
  const outline = (t: number) => smoothPath(bandPoints(shape, t, 0, 0, radius, 40));
  return {
    plate: new Path2D(outline(1)),
    bands: EMBLEM_BANDS.map((b) => new Path2D(outline(b.outer) + (b.inner > 0 ? outline(b.inner) : ""))),
  };
}

/** How far it is from a point to the edge of the field in one direction. */
function toEdge(x: number, y: number, a: number, width: number, height: number): number {
  const cx = Math.cos(a);
  const cy = Math.sin(a);
  const tx = cx > 0 ? (width - x) / cx : cx < 0 ? -x / cx : Infinity;
  const ty = cy > 0 ? (height - y) / cy : cy < 0 ? -y / cy : Infinity;
  return Math.min(tx, ty);
}

function plant(x: number, y: number, seed: number, width: number, height: number, first: boolean, now: number): Net {
  const rand = mulberry32(seed);
  const radius = first ? 21 : 13;
  const { plate, bands } = stonePaths(first ? EMBLEM_SHAPE : stoneShape(seed), radius);
  const count = first ? 8 : 6;
  const turn = rand() * Math.PI * 2;
  const tips: Tip[] = [];
  for (let i = 0; i < count; i++) {
    const a = turn + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.44;
    // A root runs most of the way to the edge it is heading for, so the network takes the shape of the field.
    const room = Math.max(40, toEdge(x, y, a, width, height) - 30);
    const left = Math.min(room, first ? 640 : 360) * (0.66 + rand() * 0.3);
    const w = (first ? 2.9 : 2.2) + rand() * 0.8;
    tips.push({
      x: x + Math.cos(a) * radius * 0.86,
      y: y + Math.sin(a) * radius * 0.86,
      a,
      home: a,
      w,
      taper: (w - THIN) / left,
      curl: (rand() - 0.5) * 0.6,
      left,
      acc: 0,
    });
  }
  return { x, y, rand, tips, paths: WIDTHS.map(() => new Path2D()), segments: 0, tipsMade: count, plate, bands, radius, born: now, leaving: null };
}

/** Grows every tip of a network by `length` px. Returns false once nothing is left to grow. */
function grow(net: Net, length: number, width: number, height: number, pointer: { x: number; y: number } | null): boolean {
  const { rand } = net;
  const born: Tip[] = [];
  for (const tip of net.tips) {
    tip.acc += length;
    while (tip.acc >= STEP && tip.left > 0 && tip.w >= THIN) {
      tip.acc -= STEP;
      // A root wanders: its turning drifts at random, eases back toward straight, and is drawn back to the way it set out.
      tip.curl = (tip.curl + (rand() - 0.5) * 0.34) * 0.94;
      tip.a += tip.curl * 0.1 + wrap(tip.home - tip.a) * 0.018;
      if (pointer) {
        const dx = pointer.x - tip.x;
        const dy = pointer.y - tip.y;
        const dist = Math.hypot(dx, dy);
        // The pointer bends a root toward itself. It cannot turn one round: a root keeps within a quarter turn of the way it set out.
        if (dist < REACH && dist > 48) {
          tip.a += wrap(Math.atan2(dy, dx) - tip.a) * 0.075 * (1 - dist / REACH);
          tip.a = tip.home + Math.max(-0.85, Math.min(0.85, wrap(tip.a - tip.home)));
        }
      }
      // A root that reaches an edge ends there.
      if (tip.x < 4 || tip.x > width - 4 || tip.y < 4 || tip.y > height - 4) {
        tip.left = 0;
        break;
      }
      const nx = tip.x + Math.cos(tip.a) * STEP;
      const ny = tip.y + Math.sin(tip.a) * STEP;
      const path = net.paths[bucket(tip.w)];
      path.moveTo(tip.x, tip.y);
      path.lineTo(nx, ny);
      net.segments += 1;
      tip.x = nx;
      tip.y = ny;
      tip.left -= STEP;
      tip.w -= STEP * tip.taper;
      if (tip.w > 0.8 && tip.left > 24 && net.tipsMade < MAX_TIPS && rand() < STEP * 0.019) {
        const side = rand() < 0.5 ? -1 : 1;
        const a = tip.a + side * (0.38 + rand() * 0.5);
        const left = tip.left * (0.4 + rand() * 0.45);
        const w = tip.w * (0.52 + rand() * 0.2);
        born.push({ x: nx, y: ny, a, home: a, w, taper: (w - THIN) / left, curl: side * 0.4, left, acc: 0 });
        net.tipsMade += 1;
      }
      if (net.segments >= MAX_SEGMENTS) tip.left = 0;
    }
  }
  net.tips = net.tips.filter((t) => t.left > 0 && t.w >= THIN).concat(born);
  return net.tips.length > 0;
}

export function RootField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useSyncExternalStore(subscribeMotion, motionReduced, () => true);
  const state = useRef({
    nets: [] as Net[],
    width: 0,
    height: 0,
    dpr: 1,
    pointer: null as { x: number; y: number } | null,
    visible: false,
    started: false,
    frame: 0,
    last: 0,
    planted: 0,
    still: true,
  });

  const draw = useCallback((now: number) => {
    const el = canvas.current;
    const s = state.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.clearRect(0, 0, s.width, s.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const net of s.nets) {
      const arriving = s.still ? 1 : Math.min(1, (now - net.born) / 420);
      const leaving = net.leaving === null ? 1 : Math.max(0, 1 - (now - net.leaving) / FADE);
      const alpha = arriving * leaving;
      ctx.strokeStyle = "#cfae92";
      for (let i = 0; i < WIDTHS.length; i++) {
        ctx.globalAlpha = alpha * (0.4 + 0.52 * (i / (WIDTHS.length - 1)));
        ctx.lineWidth = WIDTHS[i];
        ctx.stroke(net.paths[i]);
      }
      // The part of each growing root that is not a whole step yet, so growth looks even.
      for (const tip of net.tips) {
        if (tip.acc <= 0) continue;
        const i = bucket(tip.w);
        ctx.globalAlpha = alpha * (0.4 + 0.52 * (i / (WIDTHS.length - 1)));
        ctx.lineWidth = WIDTHS[i];
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x + Math.cos(tip.a) * tip.acc, tip.y + Math.sin(tip.a) * tip.acc);
        ctx.stroke();
      }
      // The stone the roots start from.
      const scale = s.still ? 1 : 0.6 + 0.4 * (1 - Math.pow(1 - arriving, 3));
      ctx.save();
      ctx.translate(net.x, net.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = leaving;
      ctx.fillStyle = "#1b1918";
      ctx.fill(net.plate);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#f4eee7";
      for (const band of net.bands) ctx.fill(band, "evenodd");
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }, []);

  // The loop asks for its next frame through a ref, so the function does not have to name itself.
  const loop = useRef<FrameRequestCallback>(() => {});
  const tick = useCallback(
    (now: number) => {
      const s = state.current;
      s.frame = 0;
      const dt = Math.min(0.05, s.last ? (now - s.last) / 1000 : 0.016);
      s.last = now;
      let busy = false;
      for (const net of s.nets) {
        if (net.leaving === null && net.tips.length && grow(net, SPEED * dt, s.width, s.height, s.pointer)) busy = true;
        // With reduced motion a network arrives complete, so there is nothing to wait for.
        if ((!s.still && now - net.born < 420) || net.leaving !== null) busy = true;
      }
      s.nets = s.nets.filter((net) => net.leaving === null || now - net.leaving < FADE);
      draw(now);
      if (busy && s.visible) s.frame = requestAnimationFrame(loop.current);
      else s.last = 0;
    },
    [draw],
  );
  useEffect(() => {
    loop.current = tick;
  }, [tick]);

  const kick = useCallback(() => {
    const s = state.current;
    if (!s.frame && s.visible) s.frame = requestAnimationFrame(tick);
  }, [tick]);

  const add = useCallback(
    (x: number, y: number) => {
      const s = state.current;
      if (!s.width) return;
      const now = performance.now();
      const first = s.planted === 0;
      const net = plant(x, y, 0x9e3779b9 ^ Math.imul(s.planted + 1, 2654435761), s.width, s.height, first, now);
      s.planted += 1;
      s.nets.push(net);
      const alive = s.nets.filter((n) => n.leaving === null);
      if (alive.length > MAX_NETS) alive[0].leaving = now;
      if (s.still) {
        // Reduced motion: the network is there at once, fully grown.
        while (grow(net, STEP * 40, s.width, s.height, null));
        s.nets = s.nets.filter((n) => n.leaving === null);
        draw(now);
      } else {
        kick();
      }
    },
    [draw, kick],
  );

  /** Where the next root goes when it is set down from the keyboard: spread over the field, never twice in one place. */
  const addNext = useCallback(() => {
    const s = state.current;
    const k = s.planted;
    const fx = (0.31 + k * 0.618034) % 1;
    const fy = (0.47 + k * 0.754878) % 1;
    add(s.width * (0.12 + fx * 0.76), s.height * (0.16 + fy * 0.68));
  }, [add]);

  useEffect(() => {
    const s = state.current;
    s.still = still;
    const el = canvas.current;
    if (!el) return;

    const begin = () => {
      if (s.started || !s.visible || !s.width) return;
      s.started = true;
      add(s.width * (s.width > 560 ? 0.4 : 0.5), s.height * 0.5);
    };

    const size = () => {
      const box = el.getBoundingClientRect();
      const width = Math.floor(box.width);
      const height = Math.floor(box.height);
      if (!width || !height || (width === s.width && height === s.height)) return;
      s.width = width;
      s.height = height;
      s.dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * s.dpr);
      el.height = Math.round(height * s.dpr);
      // Positions belong to the old size: start again from one stone.
      s.nets = [];
      s.planted = 0;
      s.started = false;
      begin();
    };

    const ro = new ResizeObserver(size);
    ro.observe(el);
    const io = new IntersectionObserver(
      ([entry]) => {
        s.visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
        if (s.visible) {
          begin();
          kick();
        }
      },
      { threshold: [0, 0.15] },
    );
    io.observe(el);
    size();

    return () => {
      ro.disconnect();
      io.disconnect();
      if (s.frame) cancelAnimationFrame(s.frame);
      s.frame = 0;
      s.last = 0;
    };
  }, [add, kick, still]);

  return (
    <div className={styles.field}>
      <canvas
        ref={canvas}
        aria-hidden="true"
        onPointerMove={(e) => {
          if (e.pointerType === "touch") return;
          const box = e.currentTarget.getBoundingClientRect();
          state.current.pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
        }}
        onPointerLeave={() => {
          state.current.pointer = null;
        }}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          add(e.clientX - box.left, e.clientY - box.top);
        }}
      />
      <p className={styles.hint}>
        <button type="button" onClick={addNext}>
          Start another root
        </button>
        <span>or pick a spot in the field.</span>
      </p>
    </div>
  );
}
