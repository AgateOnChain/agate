/**
 * Colours for code that draws on a canvas. They mirror the CSS tokens in globals.css.
 * A test keeps the two in step.
 */

/**
 * The colours as the brand page prints them: the value on light pages and in dark sections.
 * A test compares every value with globals.css, so the page cannot print a colour the site does not use.
 */
export const BRAND_COLOURS = [
  { name: "Ground", token: "--bg", paper: "#fbe6cd", night: "#2b0a06", use: "The page itself: a pale layer of the stone, or its dark inside." },
  { name: "Ink", token: "--fg", paper: "#2e0f09", night: "#fff3e0", use: "Text, the emblem and quiet lines." },
  { name: "Fire", token: "--fire", paper: "#c8431d", night: "#e0602a", use: "The bright layers of the stone. Pictures and marks, never small text." },
  { name: "Amber", token: "--amber", paper: "#ec8640", night: "#f3ab62", use: "The lighter layers next to it." },
  { name: "Green", token: "--in", paper: "#0d5638", night: "#7fe3a6", use: "Bought, value arriving, and read from the chain." },
  { name: "Red", token: "--burn", paper: "#a02409", night: "#ff8f66", use: "Sold, destroyed, or failed." },
  { name: "Teal", token: "--held", paper: "#245a5e", night: "#9fd3cf", use: "Locked, or held by a program." },
] as const;

/** The layers of a cut agate, from the dark inside to the rind. `src/lib/agate/ground.ts` puts them in order. */
export const STONE_COLOURS = {
  dark: ["#2b0a06", "#34100a", "#3d110a", "#48150c", "#54190f"],
  glow: ["#7b2012", "#a3301a", "#c8431d", "#e0602a", "#ec8640", "#f3ab62"],
  pale: ["#fff3e0", "#f9d3a0"],
  track: ["#3a100a", "#48150c", "#54190f"],
  rind: ["#5b392d", "#38201a"],
  /** The crystal in the middle, dark and light. */
  crystal: ["#4b2a24", "#f5e9de"],
} as const;

/** What is drawn on the stone: light, because the stone is dark where it stands. */
export const STONE = {
  /** Under a name, and around a line where it crosses the bright bands. */
  plate: "#2b0a06",
  label: "#fff3e0",
  soft: "#ecc7a3",
  /** Tokens that moved without a trade. */
  line: "#f4d9b8",
  /** Tokens that reached a wallet from a pool, and tokens that went back into one. */
  buy: "#7fe3a6",
  sell: "#ff8f66",
  /** Tokens destroyed. */
  burn: "#ffd36b",
  /** What travels along a line. */
  pearl: "#fffaf2",
  /** The two inner parts of the token's crystal: the largest wallets, and what programs hold. Bright and deep. */
  wallets: ["#f09a55", "#c8431d"],
  held: ["#fff3e0", "#f6c88f"],
} as const;

/** What is drawn next to the stone, on the ground it lies on. The colours of `.ground` in globals.css. */
export const GROUND = {
  plate: "#f2ab78",
  /** Names, dots and lines. */
  ink: "#2e0f09",
  /** The second line of a label. */
  soft: "#632a18",
  /** Quiet outlines. */
  faint: "#b2653a",
  /** The bead that travels along a line. */
  pearl: "#fffaf2",
  /** Value that arrived, and value that left. */
  buy: "#0d4a2d",
  sell: "#8a1c0a",
  /** Tokens destroyed. */
  burn: "#8a1c0a",
} as const;

/** `#rrggbb` to `rgba(r,g,b,a)`. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
