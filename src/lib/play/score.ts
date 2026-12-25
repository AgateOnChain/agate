import { secondsAt, SONGS, songOf, type Song, type SongId } from "./songs";

/*
 * What a run is worth. The browser and the server work it out with this same code: the browser to
 * show it at once, the server because a number that a browser sends proves nothing.
 */

export const LEVELS = ["easy", "normal", "hard", "expert"] as const;
export type Level = (typeof LEVELS)[number];

/** What makes a level harder, and what it pays for that. */
interface Rules {
  name: string;
  /** The most a run can earn. */
  most: number;
  /** How fast the song goes, next to how it is written. */
  speed: number;
  /** How far off a hit may be, next to the grades below. */
  ease: number;
  /** Seconds a mark is seen before its moment. */
  ahead: number;
  /** Notes that follow sooner than this many seconds play by themselves: on a beat, and between two. */
  skip?: [on: number, between: number];
  /** Long notes are hit twice. "all" splits every other single beat too. */
  split?: "long" | "all";
}
export const RULES: Record<Level, Rules> = {
  easy: { name: "Easy", most: 250_000, speed: 0.9, ease: 1.3, ahead: 1.1, skip: [0.29, 0.5] },
  normal: { name: "Normal", most: 500_000, speed: 1, ease: 1.1, ahead: 0.95, skip: [0.2, 0.24] },
  hard: { name: "Hard", most: 750_000, speed: 1.12, ease: 1, ahead: 0.8, split: "long" },
  expert: { name: "Expert", most: 1_000_000, speed: 1.3, ease: 0.8, ahead: 0.65, split: "all" },
};
/** No level asks for two hits closer together than this, in seconds. */
export const CLOSEST = 0.125;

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

/** What one hit is worth, by how far it was off. A level widens or narrows every window. */
const GRADES = [
  { word: "perfect", within: 50, worth: 1 },
  { word: "close", within: 95, worth: 0.7 },
  { word: "rough", within: 150, worth: 0.4 },
] as const;
export type Grade = (typeof GRADES)[number];

/** The furthest a hit may be off and still count, in milliseconds. */
export const reachOf = (level: Level) => GRADES[2].within * RULES[level].ease;

export function gradeOf(late: number, level: Level): Grade | null {
  return GRADES.find((g) => Math.abs(late) <= g.within * RULES[level].ease) ?? null;
}

/** A song as one level plays it: its speed, the notes the player hits and those that play by themselves. */
export interface Chart {
  song: Song;
  marks: Mark[];
  rest: Mark[];
}

export function chartOf(written: Song, level: Level): Chart {
  const { skip, split } = RULES[level];
  const song = atSpeed(written, RULES[level].speed);
  const marks: Mark[] = [];
  const rest: Mark[] = [];
  const add = (list: Mark[], midi: number, beat: number, len: number) => {
    const at = secondsAt(song, beat);
    list.push({ midi, at, hold: secondsAt(song, beat + len) - at });
  };
  let last = -9;
  let singles = 0;
  song.notes.forEach((n, i) => {
    const at = secondsAt(song, n.beat);
    const steps = n.beat / song.grid;
    const between = Math.abs(steps - Math.round(steps)) > 1e-6;
    if (skip && at - last <= skip[between ? 1 : 0]) return add(rest, n.midi, n.beat, n.len);
    last = at;
    const long = n.len >= 2 * song.grid - 1e-6;
    const single = !long && !between && Math.abs(n.len - song.grid) < 1e-6;
    const half = n.len / 2;
    // The last note rings out. A half that falls between the sixteenths of the beat would sound like a slip.
    const fits = i < song.notes.length - 1 && Number.isInteger((half / song.grid) * 4) && secondsAt(song, n.beat + half) - at >= CLOSEST;
    if (split && fits && (long || (split === "all" && single && singles++ % 2 === 1))) {
      add(marks, n.midi, n.beat, half);
      add(marks, n.midi, n.beat + half, half);
    } else add(marks, n.midi, n.beat, n.len);
  });
  return { song, marks, rest };
}

/** The song faster or slower, but never so fast that two of its notes come closer than hands can follow. */
function atSpeed(song: Song, speed: number): Song {
  let gap = Infinity;
  for (let i = 1; i < song.notes.length; i++) gap = Math.min(gap, secondsAt(song, song.notes[i].beat) - secondsAt(song, song.notes[i - 1].beat));
  const by = speed > 1 ? Math.max(1, Math.min(speed, gap / CLOSEST)) : speed;
  return { ...song, bpm: [song.bpm[0] * by, song.bpm[1] * by] };
}

/** The most a song can earn, on its hardest level. */
export const MOST_POINTS = RULES.expert.most;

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

/** Four fifths of a level's points are for hitting well and one fifth is for the longest row of hits without a miss. */
export const pointsOf = (worth: number, streak: number, marks: number, level: Level) => (marks ? Math.round((RULES[level].most * (0.8 * worth + 0.2 * streak)) / marks) : 0);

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
  r.points = pointsOf(sum, r.streak, marks, level);
  return r;
}

/** Played this well, the whole stone comes open. */
export const OPEN_AT = 0.95;
export const LAYERS = 79;
export const layersOf = (accuracy: number) => (accuracy >= OPEN_AT ? LAYERS : Math.min(LAYERS - 1, Math.floor((LAYERS * accuracy) / OPEN_AT)));

// --- the levels of a song --------------------------------------------------

/** One level of one song. */
export type Stage = `${SongId}-${Level}`;
export const STAGES = SONGS.flatMap((s) => LEVELS.map((l): Stage => `${s.id}-${l}`));

/** The best points by level, as a browser keeps them. */
export type Best = Partial<Record<Stage, number>>;

/** The points that clear a level. */
export const clearAt = (level: Level) => RULES[level].most * 0.6;
export const cleared = (best: Best, song: SongId, level: Level) => (best[`${song}-${level}`] ?? 0) >= clearAt(level);

/** The level to clear first, or null when this one is open. Whoever cleared a harder one needs no easier one. */
export function lockedBy(best: Best, song: SongId, level: Level): Level | null {
  const at = LEVELS.indexOf(level);
  // Easy and Normal are open from the start, so that nobody who can play has to begin at the bottom.
  if (at < 2 || LEVELS.slice(at - 1).some((l) => cleared(best, song, l))) return null;
  return LEVELS[at - 1];
}

export function stageOf(song: unknown, level: unknown): { song: Song; level: Level; stage: Stage } | null {
  const s = songOf(song);
  return s && isLevel(level) ? { song: s, level, stage: `${s.id}-${level}` } : null;
}

// --- the rankings ---------------------------------------------------------

/** One ranking per song, whatever the level, one of everything together, and one of the round that is on. */
export type Board = SongId | "all" | "round";
export const isBoard = (x: unknown): x is Board => x === "all" || x === "round" || Boolean(songOf(x));

/** The total is the best run of every song. */
export const totalOf = (best: Iterable<number>) => [...best].reduce((a, b) => a + b, 0);
