import { secondsAt, SONGS, songOf, type Song, type SongId } from "./songs";

/*
 * What a run is worth. The browser and the server work it out with this same code: the browser to
 * show it at once, the server because a number that a browser sends proves nothing.
 */

export const LEVELS = ["easy", "full"] as const;
export type Level = (typeof LEVELS)[number];
export const isLevel = (x: unknown): x is Level => LEVELS.includes(x as Level);

/** A note the player has to hit. */
export interface Mark {
  midi: number;
  /** Seconds from the start of the song, and how long the note is held. */
  at: number;
  hold: number;
}

/** One hit: the number of its mark, and how late it came in whole milliseconds. Early is negative. */
export type Hit = [mark: number, late: number];

/** What one hit is worth, by how far it was off. On the easy level every window is wider. */
const GRADES = [
  { word: "perfect", within: 50, worth: 1 },
  { word: "close", within: 95, worth: 0.7 },
  { word: "rough", within: 150, worth: 0.4 },
] as const;
export type Grade = (typeof GRADES)[number];

const EASE: Record<Level, number> = { easy: 1.3, full: 1 };

/** The furthest a hit may be off and still count, in milliseconds. */
export const reachOf = (level: Level) => GRADES[2].within * EASE[level];

export function gradeOf(late: number, level: Level): Grade | null {
  return GRADES.find((g) => Math.abs(late) <= g.within * EASE[level]) ?? null;
}

/** Splits a melody into the notes the player hits and those that play by themselves. */
export function marksOf(song: Song, level: Level): { marks: Mark[]; rest: Mark[] } {
  const marks: Mark[] = [];
  const rest: Mark[] = [];
  let last = -9;
  for (const n of song.notes) {
    const at = secondsAt(song, n.beat);
    const mark = { midi: n.midi, at, hold: secondsAt(song, n.beat + n.len) - at };
    // The easy level leaves out what follows too soon, and sooner so between two beats.
    const onBeat = Math.abs(n.beat / song.grid - Math.round(n.beat / song.grid)) < 1e-6;
    if (level === "full" || at - last > (onBeat ? 0.29 : 0.5)) {
      marks.push(mark);
      last = at;
    } else rest.push(mark);
  }
  return { marks, rest };
}

export const MOST_POINTS = 1_000_000;

export interface Result {
  points: number;
  /** The most hits in a row. */
  streak: number;
  perfect: number;
  close: number;
  missed: number;
  /** How well the notes were hit, between 0 and 1. */
  accuracy: number;
}

/** 800,000 points for hitting well and 200,000 for the longest run of hits without a miss. */
export const pointsOf = (worth: number, streak: number, marks: number) => (marks ? Math.round((800_000 * worth + 200_000 * streak) / marks) : 0);

export function resultOf(marks: number, hits: readonly Hit[], level: Level): Result {
  const worth = new Map(hits.map(([mark, late]) => [mark, gradeOf(late, level)?.worth ?? 0]));
  const r: Result = { points: 0, streak: 0, perfect: 0, close: 0, missed: 0, accuracy: 0 };
  let sum = 0;
  let row = 0;
  for (let i = 0; i < marks; i++) {
    const w = worth.get(i) ?? 0;
    sum += w;
    row = w ? row + 1 : 0;
    r.streak = Math.max(r.streak, row);
    if (w === 1) r.perfect++;
    else if (w) r.close++;
    else r.missed++;
  }
  r.accuracy = marks ? sum / marks : 0;
  r.points = pointsOf(sum, r.streak, marks);
  return r;
}

/** Played this well, the whole stone comes open. */
export const OPEN_AT = 0.95;
export const LAYERS = 79;
export const layersOf = (accuracy: number) => (accuracy >= OPEN_AT ? LAYERS : Math.min(LAYERS - 1, Math.floor((LAYERS * accuracy) / OPEN_AT)));

// --- the rankings ---------------------------------------------------------

export type SongBoard = `${SongId}-${Level}`;
/** One ranking per song and level, and one of everything together. */
export type Board = SongBoard | "all";

export const SONG_BOARDS = SONGS.flatMap((s) => LEVELS.map((l): SongBoard => `${s.id}-${l}`));

export function isBoard(x: unknown): x is Board {
  return x === "all" || SONG_BOARDS.includes(x as SongBoard);
}

export function boardOf(song: unknown, level: unknown): { song: Song; level: Level; board: SongBoard } | null {
  const s = songOf(song);
  return s && isLevel(level) ? { song: s, level, board: `${s.id}-${level}` } : null;
}

/** The total counts each song once: the best run with every note, or half of the best easy run if that is more. */
export function totalOf(best: Partial<Record<SongBoard, number>>): number {
  let sum = 0;
  for (const s of SONGS) sum += Math.max(best[`${s.id}-full`] ?? 0, Math.round((best[`${s.id}-easy`] ?? 0) / 2));
  return sum;
}
export const MOST_TOTAL = SONGS.length * MOST_POINTS;
