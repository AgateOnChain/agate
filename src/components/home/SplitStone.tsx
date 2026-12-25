"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { seedOf } from "@/lib/agate/shape";
import { flyChips, paintSplit } from "./splitPainter";
import styles from "./SplitStone.module.css";

const SEED = seedOf("Agate");
/** Sealed only to be looked at: the question about the address of Solana's own system program. */
const EXAMPLE = "/api/account/11111111111111111111111111111111";
/** How far the halves may be pulled apart by hand, where 1 is where they come to rest. */
const WIDEST = 1.25;

const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox\//, "Firefox"],
  [/Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const DEVICES: [RegExp, string][] = [
  [/iPhone/, "an iPhone"],
  [/iPad/, "an iPad"],
  [/Android/, "Android"],
  [/Mac/, "a Mac"],
  [/Windows/, "Windows"],
  [/Linux/, "Linux"],
];

/** What any site learns from a visit. Read here to show it, and sent nowhere. */
let visitor: string | null = null;
function readVisitor(): string {
  if (visitor) return visitor;
  const agent = navigator.userAgent;
  const named = (list: [RegExp, string][]) => list.find(([mark]) => mark.test(agent))?.[1];
  const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (visitor = `${named(BROWSERS) ?? "Your browser"} on ${named(DEVICES) ?? "your device"}\nToday at ${time}`);
}
const never = () => () => {};

/**
 * The picture of a private lookup: a stone that breaks in two. One half carries who asks, the other
 * what is asked, and no server gets both. It breaks once by itself, when it is first looked at. After that it
 * answers to the hand: pull the halves apart, push them together, or press one of the two buttons.
 */
export function SplitStone() {
  const scene = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLCanvasElement>(null);
  const right = useRef<HTMLCanvasElement>(null);
  const shut = useRef<HTMLCanvasElement>(null);
  const edge = useRef<HTMLCanvasElement>(null);
  const chips = useRef<HTMLCanvasElement>(null);
  const blade = useRef<SVGPathElement>(null);
  const crack = useRef<[number, number][]>([]);
  /** How far apart the halves are, what moves them now, and what the hand holds. */
  const motion = useRef({ at: 0, raf: 0, touched: false, stopChips: () => {} });
  const held = useRef<{ x: number; at: number; side: number; width: number; far: number } | null>(null);
  const [cut, setCut] = useState(false);
  const who = useSyncExternalStore(never, readVisitor, () => "Your browser\nThe time");

  const put = useCallback((at: number) => {
    motion.current.at = at;
    scene.current?.style.setProperty("--p", at.toFixed(4));
  }, []);

  const slide = useCallback(
    (to: number, ms: number) => {
      const m = motion.current;
      cancelAnimationFrame(m.raf);
      const from = m.at;
      if (ms === 0 || from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return put(to);
      const start = performance.now();
      const frame = (now: number) => {
        const t = Math.min(1, Math.max(0, now - start) / ms);
        // Apart with a swing, together with a click.
        const eased = to > from ? 1 - (1 - t) ** 3 * Math.cos(t * 4.4) : 1 - (1 - t) ** 4;
        put(t === 1 ? to : from + (to - from) * eased);
        if (t < 1) m.raf = requestAnimationFrame(frame);
      };
      m.raf = requestAnimationFrame(frame);
    },
    [put],
  );

  const strike = useCallback(() => {
    setCut(true);
    const path = blade.current;
    if (!path || !chips.current || motion.current.at > 0.4 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return slide(1, 700);
    const length = path.getTotalLength();
    path.style.strokeDasharray = String(length);
    const light = path.animate([{ strokeDashoffset: length, opacity: 1 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 420, easing: "cubic-bezier(.5,0,.8,.6)" });
    light.onfinish = () => {
      path.animate([{ strokeDashoffset: 0, opacity: 1 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 360 });
      motion.current.stopChips();
      if (chips.current) motion.current.stopChips = flyChips(chips.current, crack.current);
      slide(1, 1050);
    };
  }, [slide]);

  const join = useCallback(() => {
    setCut(false);
    slide(0, 520);
  }, [slide]);

  useEffect(() => {
    let gone = false;
    let timer = 0;
    let seen: IntersectionObserver | undefined;
    const m = motion.current;
    void (async () => {
      const bytes = await import("@/lib/client/private").then((p) => p.sealToShow(EXAMPLE)).catch(() => null);
      if (gone || !left.current || !right.current || !shut.current || !edge.current) return;
      const px = Math.min(1300, Math.round(620 * Math.min(window.devicePixelRatio || 1, 2)));
      crack.current = paintSplit({ left: left.current, right: right.current, shut: shut.current, edge: edge.current }, SEED, bytes, px);
      blade.current?.setAttribute("d", "M" + crack.current.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L"));
      scene.current?.setAttribute("data-ready", "true");
      seen = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          seen?.disconnect();
          timer = window.setTimeout(() => !m.touched && ((m.touched = true), strike()), 900);
        },
        { threshold: 0.6 },
      );
      seen.observe(left.current);
    })();
    return () => {
      gone = true;
      seen?.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(m.raf);
      m.stopChips();
    };
  }, [strike]);

  const choose = (apart: boolean) => {
    motion.current.touched = true;
    if (apart) strike();
    else join();
  };
  const take = (e: PointerEvent<HTMLDivElement>) => {
    motion.current.touched = true;
    cancelAnimationFrame(motion.current.raf);
    const box = e.currentTarget.getBoundingClientRect();
    held.current = { x: e.clientX, at: motion.current.at, side: e.clientX < box.left + box.width / 2 ? -1 : 1, width: box.width, far: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const pull = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h) return;
    const by = (e.clientX - h.x) * h.side;
    h.far = Math.max(h.far, Math.abs(by));
    put(Math.min(WIDEST, Math.max(0, h.at + by / (h.width * 0.24))));
  };
  const drop = () => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    if (h.far < 6) return choose(h.at < 0.5);
    const apart = motion.current.at > 0.4;
    setCut(apart);
    slide(apart ? 1 : 0, 360);
  };

  return (
    <div ref={scene} className={[styles.scene, cut ? styles.cut : ""].join(" ")}>
      <div className={styles.set}>
        <div className={`${styles.side} ${styles.you}`}>
          <strong>You</strong>
          <p>{`Your IP address\n${who}`}</p>
          <p className={styles.half} aria-hidden={!cut}>
            {"Agate gets this half.\nIt sees you, not the wallet."}
          </p>
        </div>
        <div className={styles.rock} onPointerDown={take} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} aria-hidden="true">
          <div className={styles.glow} />
          <div className={styles.left}>
            <canvas ref={left} />
            <canvas ref={shut} className={styles.parted} />
          </div>
          <div className={styles.right}>
            <canvas ref={right} />
            <canvas ref={edge} className={styles.parted} />
          </div>
          <svg viewBox="0 0 1000 1000" className={styles.blade}>
            <path ref={blade} />
          </svg>
          <canvas ref={chips} className={styles.chips} />
        </div>
        <div className={`${styles.side} ${styles.wallet}`}>
          <strong>The wallet</strong>
          <p>{"What it holds\nWho it trades with\nWho paid it first"}</p>
          <p className={styles.half} aria-hidden={!cut}>
            {"A partner gets this half.\nIt sees the wallet, not you."}
          </p>
        </div>
      </div>
      <div className={styles.choice} role="group" aria-label="Who gets your search">
        <button type="button" aria-pressed={!cut} onClick={() => choose(false)}>
          A normal explorer
        </button>
        <button type="button" aria-pressed={cut} onClick={() => choose(true)}>
          Agate
        </button>
      </div>
      <p className={styles.caption} aria-live="polite">
        {cut ? "You get your answer. But neither side can see what the other one holds." : "A normal explorer gets the whole stone. It knows that you looked up this wallet."}
      </p>
    </div>
  );
}
