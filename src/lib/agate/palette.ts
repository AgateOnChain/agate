/**
 * Colours for code that draws on a canvas. They mirror the CSS tokens in globals.css.
 * A test keeps the two in step.
 */

/**
 * The colours as the brand page prints them: the value on the dark pages and on a light tile.
 * A test compares every value with globals.css, so the page cannot print a colour the site does not use.
 */
export const BRAND_COLOURS = [
  { name: "Ground", token: "--bg", paper: "#e8e3dd", night: "#131211", use: "The page itself, and the light tile on it." },
  { name: "Ink", token: "--fg", paper: "#1e1b19", night: "#fff6ec", use: "Text and the emblem." },
  { name: "Brown", token: "--brown", paper: "#8a573b", night: "#a96c49", use: "The bright layers of the stone. Tiles, pictures and marks, never small text." },
  { name: "Sand", token: "--sand", paper: "#c08e6a", night: "#cfae92", use: "The lighter layers next to it." },
  { name: "Green", token: "--in", paper: "#0b6b47", night: "#7fe3a6", use: "Bought, value arriving, and read from the chain." },
  { name: "Red", token: "--burn", paper: "#a8290d", night: "#ff8872", use: "Sold, destroyed, or failed." },
  { name: "Teal", token: "--held", paper: "#2a666b", night: "#9fd3cf", use: "Locked, or held by a program." },
] as const;

/** The layers of a cut agate, from the dark inside to the rind. `src/lib/agate/ground.ts` puts them in order. */
export const STONE_COLOURS = {
  dark: ["#1b1918", "#23211f", "#2a2725", "#3a3430", "#45403c"],
  glow: ["#553626", "#704630", "#8a573b", "#a96c49", "#c08e6a", "#cfae92"],
  pale: ["#f4eee7", "#d3c9be"],
  track: ["#262422", "#3a3430", "#45403c"],
  rind: ["#57504a", "#34302d"],
  /** The crystal in the middle, dark and light. */
  crystal: ["#3d3835", "#f1ece6"],
} as const;

/** What is drawn on the stone: light, because the stone is dark where it stands. */
export const STONE = {
  /** Under a name, and around a line where it crosses the bright bands. */
  plate: "#1b1918",
  label: "#f4eee7",
  soft: "#d8c8b8",
  /** Tokens that moved without a trade. */
  line: "#e4d8ca",
  /** Tokens that reached a wallet from a pool, and tokens that went back into one. */
  buy: "#7fe3a6",
  sell: "#ff8872",
  /** Tokens destroyed. */
  burn: "#ffd36b",
  /** What travels along a line. */
  pearl: "#fffaf2",
  /** The two inner parts of the token's crystal: the largest wallets, and what programs hold. Bright and deep. */
  wallets: ["#c98f68", "#8a573b"],
  held: ["#f4eee7", "#d8c3ad"],
} as const;

/** What is drawn next to the stone, on the ground it lies on. The colours of `.ground` in globals.css. */
export const GROUND = {
  plate: "#cdc4bb",
  /** Names, dots and lines. */
  ink: "#231d1a",
  /** The second line of a label. */
  soft: "#4f443d",
  /** Quiet outlines. */
  faint: "#85776b",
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
