"use client";

import { useEffect, useRef } from "react";
import styles from "./Strata.module.css";

interface Props {
  className?: string;
  /** A different seed gives different layers. */
  seed?: number;
  /** Brightness at the left edge, 0 to 1. Lower it where text sits on the left. */
  shade?: number;
  /** Whether the layers bend away from the pointer. */
  interactive?: boolean;
}

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

/*
 * Layers of black rock around an agate, warm where the stone lies in it: bands of unequal width and tone
 * around a centre far below the picture, with a fine pale seam between them.
 * The layers rise very slowly.
 */
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uSize;
uniform float uDpr;
uniform float uTime;
uniform vec3 uPointer;
uniform float uSeed;
uniform float uShade;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float h1(float n) { return fract(sin(n * 12.9898 + uSeed) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
float tone(float i) {
  return 0.058 + h1(i) * 0.17 + step(0.86, h1(i * 7.0 + 13.0)) * 0.12;
}
void main() {
  // CSS pixels, origin at the top left, so the picture is the same at any density.
  vec2 p = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  float t = uTime;
  vec2 q = p * 0.0026;
  vec2 w = p + (vec2(fbm(q + vec2(11.0, 3.0 + t * 0.011)), fbm(q + vec2(47.0 - t * 0.008, 29.0))) - 0.5) * 190.0;
  // The layers bend away from the pointer.
  vec2 dp = p - uPointer.xy;
  float near = exp(-dot(dp, dp) / 45000.0) * uPointer.z;
  w += normalize(dp + vec2(0.0001)) * near * 30.0;

  vec2 c = vec2(0.35 * uSize.x, uSize.y + 1.2 * max(uSize.x, 900.0));
  float b = length((w - c) * vec2(0.46, 1.0)) / 30.0 - t * 0.03;
  b += 0.55 * sin(b * 0.63) + 0.3 * sin(b * 1.9 + 1.3);
  float i = floor(b);
  float f = b - i;
  float aa = 1.6 / (30.0 * uDpr);
  float lum = mix(tone(i), tone(i + 1.0), smoothstep(1.0 - aa, 1.0, f));
  lum += 0.045 * max(0.0, 1.0 - min(f, 1.0 - f) / 0.045);
  lum += 0.008 * sin(b * 34.0 + fbm(p * 0.006) * 9.0);
  lum *= 0.82 + 0.36 * fbm(p * 0.011 + vec2(5.0, 9.0));
  vec2 uv = p / uSize;
  lum *= mix(uShade, 1.0, smoothstep(0.0, 0.72, uv.x));
  lum *= 1.0 - 0.34 * smoothstep(0.35, 1.0, uv.y);
  lum += (hash(gl_FragCoord.xy) - 0.5) * 0.07;
  // From the black of the dark sections (#0b0b0c) towards a grey that takes on the glow of the stone (#7b2012).
  vec3 grey = vec3(0.275, 0.26, 0.25);
  vec3 lit = mix(grey, vec3(0.45, 0.14, 0.08), 0.75 * smoothstep(0.3, 1.0, uv.x));
  vec3 colour = mix(vec3(0.035, 0.034, 0.036), lit, clamp((lum - 0.05) * 2.2, 0.0, 1.0));
  gl_FragColor = vec4(colour, 1.0);
}`;

/** Slowly moving layers of dark stone, drawn on the graphics card. Decorative. */
export function Strata({ className, seed = 21, shade = 1, interactive = true }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return; // The plain dark surface behind the canvas stays.

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    // One triangle that covers the whole canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);

    const u = {
      size: gl.getUniformLocation(program, "uSize"),
      dpr: gl.getUniformLocation(program, "uDpr"),
      time: gl.getUniformLocation(program, "uTime"),
      pointer: gl.getUniformLocation(program, "uPointer"),
      seed: gl.getUniformLocation(program, "uSeed"),
      shade: gl.getUniformLocation(program, "uShade"),
    };
    gl.uniform1f(u.seed, seed);
    gl.uniform1f(u.shade, shade);

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const state = { w: 0, h: 0, dpr: 1, visible: true, raf: 0, started: performance.now(), px: 0, py: 0, tx: 0, ty: 0, strength: 0, target: 0 };

    const draw = (now: number) => {
      const seconds = motion.matches ? 0 : (now - state.started) / 1000;
      // The pointer trails a little, so the layers follow it softly.
      state.px += (state.tx - state.px) * 0.08;
      state.py += (state.ty - state.py) * 0.08;
      state.strength += (state.target - state.strength) * 0.06;
      gl.uniform2f(u.size, state.w, state.h);
      gl.uniform1f(u.dpr, state.dpr);
      gl.uniform1f(u.time, seconds);
      gl.uniform3f(u.pointer, state.px, state.py, motion.matches ? 0 : state.strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.ready = "true";
    };

    const frame = (now: number) => {
      state.raf = 0;
      if (!state.visible || document.hidden) return;
      draw(now);
      if (!motion.matches) state.raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (!state.raf) state.raf = requestAnimationFrame(frame);
    };

    const resize = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      state.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      state.w = r.width;
      state.h = r.height;
      canvas.width = Math.max(1, Math.round(r.width * state.dpr));
      canvas.height = Math.max(1, Math.round(r.height * state.dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      wake();
    });
    resize.observe(canvas);

    const seen = new IntersectionObserver(([entry]) => {
      state.visible = entry.isIntersecting;
      wake();
    });
    seen.observe(canvas);

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = canvas.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      state.target = inside ? 1 : 0;
      if (inside) {
        state.tx = e.clientX - r.left;
        state.ty = e.clientY - r.top;
        if (state.strength < 0.02) {
          state.px = state.tx;
          state.py = state.ty;
        }
      }
    };
    if (interactive) window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", wake);
    motion.addEventListener("change", wake);

    return () => {
      cancelAnimationFrame(state.raf);
      resize.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", wake);
      motion.removeEventListener("change", wake);
    };
  }, [seed, shade, interactive]);

  return <canvas ref={ref} className={[styles.strata, className ?? ""].join(" ").trim()} aria-hidden="true" />;
}
