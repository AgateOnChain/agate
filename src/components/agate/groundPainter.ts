import { bandRadius, type StoneShape } from "@/lib/agate/shape";
import { rampOf, type Band, type GroundRadii } from "@/lib/agate/ground";
import { STONE_COLOURS } from "@/lib/agate/palette";

/** One picture of a stone: where it lies in the frame, its outline and its bands. */
export interface GroundFrame {
  /** Size of the frame in CSS pixels, and device pixels per CSS pixel. */
  w: number;
  h: number;
  dpr: number;
  /** Where the middle of the stone lies in the frame, and pixels per unit of the map. */
  cam: { x: number; y: number; z: number };
  shape: StoneShape;
  radii: GroundRadii;
  bands: Band[];
  /** Size of the map's core over that of the desktop map. */
  unit: number;
  seed: number;
  /** Seconds, for the light that passes over the polished face. Null leaves it out. */
  time: number | null;
}

const RAMP_WIDTH = 1024;

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

/*
 * The face of a cut agate. The bands come as a row of pixels, from the middle of the stone to its rim.
 * What the shader adds is what makes them stone: edges that wander a little, fine growth lines,
 * a rough rind, a crystal in the middle and light from the upper left.
 */
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uSize;
uniform float uDpr;
uniform vec3 uCam;
uniform vec3 uHarm[3];
uniform vec4 uRadii;
uniform float uUnit;
uniform float uSeed;
uniform float uTime;
uniform vec3 uCrystalDark;
uniform vec3 uCrystalLight;
uniform sampler2D uRamp;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2(vec2 p) { return vec2(hash(p + 3.7), hash(p * 1.3 + 41.1)); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  return 0.55 * vnoise(p) + 0.29 * vnoise(p * 2.07 + 5.3) + 0.16 * vnoise(p * 4.31 + 11.9);
}
vec3 band(float r) { return texture2D(uRamp, vec2(clamp(r / uRadii.w, 0.0005, 0.9995), 0.5)).rgb; }

// Flat faces of a crystal, each with a tone and a slope of its own.
vec3 crystal(vec2 q) {
  vec2 g = q / 15.0;
  vec2 cell = floor(g);
  float near = 9.0;
  float next = 9.0;
  vec2 id = vec2(0.0);
  vec2 away = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 o = cell + vec2(float(x), float(y));
      vec2 d = o + 0.12 + 0.76 * hash2(o + uSeed) - g;
      float l = dot(d, d);
      if (l < near) { next = near; near = l; id = o; away = d; }
      else if (l < next) next = l;
    }
  }
  float h = hash(id + uSeed * 1.7);
  float slope = dot(away, normalize(hash2(id + 9.0) - 0.5 + 0.001));
  float v = 0.12 + 0.62 * h * h + 0.42 * slope + 0.05 * sin(uTime * 0.7 + h * 40.0);
  float seam = 1.0 - smoothstep(0.02, 0.11, sqrt(next) - sqrt(near));
  return mix(uCrystalDark, uCrystalLight, clamp(v + 0.3 * seam, 0.0, 1.0));
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 p = (px - uCam.xy) / uCam.z;
  float len = length(p);
  vec2 dir = p / max(len, 0.001);
  float th = atan(p.y, p.x);
  float k = 1.0;
  for (int i = 0; i < 3; i++) k += uHarm[i].y * cos(uHarm[i].x * th + uHarm[i].z);
  float at = len / k;
  float texel = 1.0 / (uCam.z * uDpr);
  float rim = uRadii.w;
  if (at > rim + 46.0 * uUnit) { gl_FragColor = vec4(0.0); return; }

  vec2 q = p / uUnit;
  float slow = fbm(q * 0.019 + uSeed);
  float mid = fbm(q * 0.075 + uSeed * 2.0);
  float fine = vnoise(q * 0.42 + uSeed);

  // The layers wander, a little more where the stone is bright.
  float bright = smoothstep(uRadii.y - 6.0 * uUnit, uRadii.y + 10.0 * uUnit, at);
  float r = at + ((mid - 0.5) * mix(2.6, 5.2, bright) + (fine - 0.5) * mix(0.7, 1.9, bright)) * uUnit;
  float s = max(texel * 0.75, 0.22);
  vec3 c = 0.25 * (band(r - 1.5 * s) + band(r - 0.5 * s) + band(r + 0.5 * s) + band(r + 1.5 * s));

  // Growth lines, much finer than the bands. They fade before they would flicker.
  float lines = sin((at + mid * 9.0 * uUnit) * 2.6 / uUnit) * smoothstep(0.95, 0.35, texel / uUnit);
  c *= 1.0 + 0.045 * lines + 0.24 * (slow - 0.5);

  // The rind is rough and dull.
  float rind = smoothstep(uRadii.z - texel, uRadii.z + texel, r);
  c = mix(c, c * (0.62 + 0.95 * fbm(q * 0.42 + 3.0)), rind);

  // The crystal, with a pale line around it.
  float heart = 1.0 - smoothstep(uRadii.x - texel, uRadii.x + texel, at);
  c = mix(c, crystal(q), heart);
  float halo = smoothstep(1.7, 0.5, abs(at - uRadii.x - 0.6 * uUnit) / uUnit);
  c = mix(c, vec3(0.93, 0.88, 0.83), 0.85 * halo);

  // Light from the upper left, and a slow gleam that passes over the face.
  c *= 1.0 + 0.12 * dot(dir, vec2(-0.5, -0.86)) * smoothstep(uRadii.x, rim, at);
  if (uTime > 0.0) {
    float pass = dot(p, vec2(0.82, 0.57)) / rim - (mod(uTime, 13.0) / 13.0 * 4.4 - 1.7);
    c += vec3(1.0, 0.94, 0.88) * 0.075 * exp(-pass * pass * 26.0);
  }
  c += (hash(gl_FragCoord.xy) - 0.5) * 0.028;

  // A rough outline, and the shadow the stone throws on its ground.
  float edge = at + ((fbm(q * 0.11 + 7.0) - 0.5) * 6.0 + (vnoise(q * 0.6) - 0.5) * 1.8) * uUnit;
  float inside = 1.0 - smoothstep(rim - 3.6 * uUnit - texel, rim - 3.6 * uUnit + texel, edge);
  float below = max(0.0, at - rim + 5.0 * uUnit - 9.0 * uUnit * dir.y);
  float shade = 0.34 * exp(-below / (13.0 * uUnit)) * smoothstep(46.0, 20.0, (at - rim) / uUnit);
  vec3 shadow = vec3(0.11, 0.09, 0.08);
  float alpha = inside + (1.0 - inside) * shade;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0) * inside + shadow * (1.0 - inside) * shade, alpha);
}`;

export interface GroundPainter {
  /** Draws the stone. False when it could not, so that the caller draws a plain one. */
  paint: (f: GroundFrame) => boolean;
  dispose: () => void;
}

const channels = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Paints stones on a canvas of its own, on the graphics card. Null where the browser has no WebGL. */
export function createGroundPainter(canvas: HTMLCanvasElement): GroundPainter | null {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl || gl.isContextLost()) return null;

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
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const u = (name: string) => gl.getUniformLocation(program, name);
  const where = {
    size: u("uSize"),
    dpr: u("uDpr"),
    cam: u("uCam"),
    harm: u("uHarm[0]"),
    radii: u("uRadii"),
    unit: u("uUnit"),
    seed: u("uSeed"),
    time: u("uTime"),
  };
  gl.uniform3fv(u("uCrystalDark"), channels(STONE_COLOURS.crystal[0]));
  gl.uniform3fv(u("uCrystalLight"), channels(STONE_COLOURS.crystal[1]));

  let shown: Band[] | null = null;
  let lost = false;
  const onLost = () => {
    lost = true;
  };
  canvas.addEventListener("webglcontextlost", onLost);

  return {
    paint(f) {
      if (lost) return false;
      const w = Math.max(1, Math.round(f.w * f.dpr));
      const h = Math.max(1, Math.round(f.h * f.dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      if (shown !== f.bands) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, RAMP_WIDTH, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rampOf(f.bands, f.radii.rim, RAMP_WIDTH));
        shown = f.bands;
      }
      gl.uniform2f(where.size, f.w, f.h);
      gl.uniform1f(where.dpr, f.dpr);
      gl.uniform3f(where.cam, f.cam.x, f.cam.y, f.cam.z);
      gl.uniform3fv(where.harm, new Float32Array(f.shape.harmonics.flat()));
      gl.uniform4f(where.radii, f.radii.core, f.radii.calm, f.radii.rind, f.radii.rim);
      gl.uniform1f(where.unit, f.unit);
      gl.uniform1f(where.seed, (f.seed % 997) / 7);
      gl.uniform1f(where.time, f.time === null ? 0 : f.time + 0.001);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
    },
  };
}

/** The same stone as filled outlines, for a browser without WebGL. The canvas is already moved to the middle of the stone and scaled. */
export function paintPlainGround(ctx: CanvasRenderingContext2D, shape: StoneShape, radii: GroundRadii, bands: Band[]) {
  const SIDES = 96;
  const turn = Array.from({ length: SIDES }, (_, i) => {
    const th = (i / SIDES) * Math.PI * 2;
    const k = bandRadius(shape, 1, th);
    return [Math.cos(th) * k, Math.sin(th) * k] as const;
  });
  const disc = (r: number, colour: string) => {
    ctx.beginPath();
    turn.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  };
  for (let i = bands.length - 1; i >= 0; i--) disc(bands[i].to, bands[i].colour);
  disc(radii.core, STONE_COLOURS.crystal[0]);
}
