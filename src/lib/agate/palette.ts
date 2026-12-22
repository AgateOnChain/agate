/**
 * Colours for code that draws on a canvas. They mirror the CSS tokens in
 * globals.css; keep the two in step.
 */
export interface Tone {
  /** The surface the drawing sits on. */
  plate: string;
  /** Roots, dots and names. */
  ink: string;
  /** The second line of a label. */
  soft: string;
  /** Quiet outlines. */
  faint: string;
  /** Fill of quiet shapes. */
  wash: string;
  /** The bead that travels along a root. */
  pearl: string;
  /** Supply destroyed. */
  burn: string;
}

export const TONES = {
  paper: { plate: "#ffffff", ink: "#0b0b0c", soft: "#6a7370", faint: "#c4cbc8", wash: "#eceeeb", pearl: "#ffffff", burn: "#c9432a" },
  night: { plate: "#0b0b0c", ink: "#ffffff", soft: "#8b9592", faint: "#4a4f50", wash: "#1e2021", pearl: "#ffffff", burn: "#f0694c" },
} as const satisfies Record<string, Tone>;

export type ToneName = keyof typeof TONES;

/**
 * The colours as the brand page prints them: the value on light pages and in dark sections.
 * A test compares every value with globals.css, so the page cannot print a colour the site does not use.
 */
export const BRAND_COLOURS = [
  { name: "Ground", token: "--bg", paper: "#ffffff", night: "#0b0b0c", use: "The page itself." },
  { name: "Ink", token: "--fg", paper: "#0b0b0c", night: "#ffffff", use: "Text, the emblem and the lines of a graph." },
  { name: "Green", token: "--in", paper: "#0b7a55", night: "#3fcf8e", use: "Read from the chain, and value arriving." },
  { name: "Red", token: "--burn", paper: "#c9432a", night: "#f0694c", use: "Supply destroyed, and what failed." },
  { name: "Teal", token: "--held", paper: "#3c787e", night: "#86bcc1", use: "Locked, or held by a program." },
] as const;

/** `#rrggbb` to `rgba(r,g,b,a)`. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
