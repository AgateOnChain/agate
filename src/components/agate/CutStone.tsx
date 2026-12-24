"use client";

import { useEffect, useRef } from "react";
import { groundRadii } from "@/lib/agate/ground";
import { EMBLEM_SHAPE, seedOf } from "@/lib/agate/shape";
import styles from "./CutStone.module.css";
import { StoneGround } from "./stoneGround";

/** The stone every network lies on, with a band at its edge as wide as one that carries wallets. */
const RADII = groundRadii({ core: 46, calm: 96, edge: [196, 204] });
/** Room around the stone for its uneven outline and its shadow, as a share of the stone. */
const ROOM = 1.16;
const SEED = seedOf("Agate");

/**
 * The stone of the networks without its addresses. It grows once from its crystal, then only
 * light passes over it, and nothing is drawn while it is out of view. Decorative.
 */
export function CutStone({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const stone = new StoneGround();
    stone.attach(canvas);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const state = { w: 0, dpr: 1, raf: 0, visible: true, plain: false };

    const draw = (now: number): boolean => {
      const { w, dpr } = state;
      stone.aim(RADII, now);
      const growing = stone.step(now, SEED, motion.matches);
      const cam = { x: w / 2, y: w / 2, z: w / 2 / (RADII.rim * ROOM) };
      if (!state.plain && stone.paint({ w, h: w, dpr, cam, shape: EMBLEM_SHAPE, seed: SEED }, now, motion.matches)) return growing || !motion.matches;
      // Without a graphics card the stone is drawn as plain bands, once it stands still.
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      state.plain = true;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(w * dpr);
      ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);
      stone.paintPlain(ctx, EMBLEM_SHAPE);
      return growing;
    };

    const frame = (now: number) => {
      state.raf = 0;
      if (!state.visible || document.hidden || state.w === 0) return;
      const more = draw(now);
      canvas.dataset.ready = "true";
      if (more) wake();
    };
    const wake = () => {
      if (!state.raf) state.raf = requestAnimationFrame(frame);
    };

    const resize = new ResizeObserver(([entry]) => {
      state.w = Math.round(entry.contentRect.width);
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      wake();
    });
    resize.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      state.visible = entry.isIntersecting;
      wake();
    });
    seen.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    motion.addEventListener("change", wake);
    return () => {
      cancelAnimationFrame(state.raf);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", wake);
      motion.removeEventListener("change", wake);
      stone.detach();
    };
  }, []);

  return <canvas ref={ref} className={[styles.stone, className ?? ""].join(" ").trim()} aria-hidden="true" />;
}
