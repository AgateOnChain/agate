/*
 * Where a token map stands in its frame. Plain arithmetic, kept apart from the canvas so
 * that a page can ask what a frame of a given size will show before anything is drawn.
 */

/** From this scale up, labels carry their second line. Below it they would run into each other. */
export const DETAIL_SCALE = 0.8;
/** A map with few addresses has room for second lines at a smaller scale. */
const DETAIL_SCALE_FEW = 0.7;
const FEW_ADDRESSES = 20;

/** The scale from which a map with this many addresses, the token included, shows second lines. */
export function detailFrom(addresses: number): number {
  return addresses <= FEW_ADDRESSES ? DETAIL_SCALE_FEW : DETAIL_SCALE;
}
/** A map with few addresses is not blown up beyond this. */
export const MAX_FIT_SCALE = 1.25;
/** The smallest scale a map is ever drawn at. */
export const MIN_SCALE = 0.2;

/** Room kept beside the map for the labels of its outermost addresses, in pixels. */
const LABEL_ROOM = { wide: 118, narrow: 58, lonely: 24 };
/** A frame narrower than this is a phone's, where a label gets less room. */
const NARROW_BELOW = 560;
/** Room above the map, and below it for the legend, in pixels. */
const ROOM_ABOVE = 40;
const ROOM_BELOW = 82;
/** Room around the outermost address for its own mark, in the map's units. */
const MARK_ROOM = 14;

export interface Fit {
  /** Pixels per unit of the map. */
  z: number;
  /** Where the middle of the map stands in the frame, in pixels. */
  x: number;
  y: number;
}

/** How far the map reaches from its middle: its farthest address, or the token's stone if that is larger. */
export function reachOfMap(positions: Iterable<{ x: number; y: number }>, core: number): number {
  let reach = core;
  for (const p of positions) reach = Math.max(reach, Math.hypot(p.x, p.y));
  return reach + MARK_ROOM;
}

/**
 * The scale and place that show the whole map with room for the labels around it.
 * Null while the frame has no size. A lonely map is a token with no address around it.
 */
export function fitMap(view: { w: number; h: number }, reach: number, lonely: boolean): Fit | null {
  const { w, h } = view;
  if (w === 0 || h === 0) return null;
  const room = lonely ? LABEL_ROOM.lonely : w < NARROW_BELOW ? LABEL_ROOM.narrow : LABEL_ROOM.wide;
  const tall = h - ROOM_ABOVE - ROOM_BELOW;
  const z = lonely ? 1 : Math.min(MAX_FIT_SCALE, Math.max(MIN_SCALE, Math.min((w - room * 2) / (reach * 2), tall / (reach * 2))));
  return { z, x: w / 2, y: ROOM_ABOVE + tall / 2 };
}
