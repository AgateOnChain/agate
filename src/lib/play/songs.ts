/**
 * The songs of the game: three tracks written for Agate, and six melodies old enough to belong to everyone.
 * No song someone else holds rights to belongs here, not even played again from the notes.
 *
 * "E5:.5" is the E of the fifth octave for half a beat, "r" is a rest and "|" ends a bar. A note without a
 * length lasts the unit of its part. Every bar is checked against its length, so a slip in the
 * writing stops the build and not the music.
 */

export interface Note {
  /** Where the note starts and how long it lasts, in beats. */
  beat: number;
  len: number;
  midi: number;
}

export interface Chord {
  /** 0 to 11, counted from C. */
  root: number;
  tones: number[];
}

/**
 * The beat of a track, written like a drum machine: one string per bar, one sign per sixteenth of it.
 * The bars take turns. "." is silence.
 */
export interface Groove {
  kick: string[];
  /** "x" a snare. */
  snare: string[];
  /** "x" closed, "o" open, "r" a roll of three. */
  hat: string[];
  /** "x" the root of the chord, "5" its fifth, "8" the octave, "/" the root sliding up to the octave. Each lasts until the next. */
  bass: string[];
}

/** What a player reads about a song. */
export interface SongInfo {
  id: SongId;
  name: string;
  by: string;
  pace: "Gentle" | "Lively" | "Fast";
}

export interface Song extends SongInfo {
  notes: Note[];
  beats: number;
  chords: Chord[];
  /** Beats per minute at the start and at the end. */
  bpm: [number, number];
  /** The beat the drums come in at. */
  drums: number;
  /** Beats per chord. */
  per: number;
  /** The beat the accompaniment counts in. */
  grid: number;
  /** The bass walks on every beat. */
  walking?: boolean;
  /** Takes the place of the simple accompaniment. */
  groove?: Groove;
  /** From where to where the beat stops, in beats. */
  pause?: [number, number];
  /** What the melody is played on. The stone sounds with it. */
  voice?: "bell" | "pluck";
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

interface Part {
  notes: Note[];
  beats: number;
}

function pitch(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

function part(text: string, unit: number, bar: number, up = 0): Part {
  const notes: Note[] = [];
  let at = 0;
  for (const written of text.split("|").map((b) => b.trim()).filter(Boolean)) {
    let sum = 0;
    for (const token of written.split(/\s+/)) {
      const [name, length] = token.split(":");
      const len = length ? Number(length) : unit;
      if (name !== "r") notes.push({ beat: at + sum, len, midi: pitch(name) + up });
      sum += len;
    }
    if (Math.abs(sum % bar) > 1e-6) throw new Error(`A bar lasts ${sum} beats: ${written}`);
    at += sum;
  }
  return { notes, beats: at };
}

function join(...parts: Part[]): Part {
  const notes: Note[] = [];
  let at = 0;
  for (const p of parts) {
    for (const n of p.notes) notes.push({ ...n, beat: n.beat + at });
    at += p.beats;
  }
  return { notes, beats: at };
}

function chords(text: string, up = 0): Chord[] {
  return text
    .trim()
    .split(/\s+/)
    .map((name) => {
      const m = /^([A-G])([#b]?)(m?)$/.exec(name);
      if (!m) throw new Error(`Not a chord: ${name}`);
      const root = (STEP[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? 11 : 0) + up) % 12;
      return { root, tones: [root, root + (m[3] ? 3 : 4), root + 7] };
    });
}

const jingle = join(
  part("D4 B4 A4 G4 | D4:3 D4:.5 D4:.5 | D4 B4 A4 G4 | E4:4 | E4 C5 B4 A4 | F#4:4 | D5 D5 C5 A4 | B4:4 | D4 B4 A4 G4 | D4:4 | D4 B4 A4 G4 | E4:3 E4 | E4 C5 B4 A4 | D5 D5 D5 D5 | E5 D5 C5 A4 | G4:2 D5:2", 1, 4),
  part("B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:.5 | B4:4 | C5 C5 C5:1.5 C5:.5 | C5 B4 B4 B4:.5 B4:.5 | B4 A4 A4 B4 | A4:2 D5:2 | B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:.5 | B4:4 | C5 C5 C5:1.5 C5:.5 | C5 B4 B4 B4:.5 B4:.5 | D5 D5 C5 A4 | G4:4", 1, 4),
);

const ODE_A = "F#4 F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4 | ";
const ODE_END = "E4:1.5 D4:.5 D4:2 | ";
const ODE_B = "E4 E4 F#4 D4 | E4 F#4:.5 G4:.5 F#4 D4 | E4 F#4:.5 G4:.5 F#4 E4 | D4 E4 A3:2 | ";
const ode = join(part(`${ODE_A}F#4:1.5 E4:.5 E4:2 | ${ODE_A}${ODE_END}`, 1, 4), part(ODE_B + ODE_A + ODE_END, 1, 4), part(ODE_B + ODE_A + ODE_END, 1, 4, 12));

const fifth = part(
  `r G4 G4 G4 | Eb4:2 | r:2 | r F4 F4 F4 | D4:2 | r:2 | r G4 G4 G4 | r Ab4 Ab4 Ab4 | r Eb5 Eb5 Eb5 | C5:2 | r G4 G4 G4 | r Ab4 Ab4 Ab4 | r F5 F5 F5 | D5:2 | r G5 G5 F5 | Eb5:1 r:1 | r G5 G5 F5 | Eb5:1 r:1 | r G5 G5 F5 | Eb5:1 C5:1 | G5:2 |
   r Ab4 Ab4 Ab4 | F4:2 | r:2 | r Bb3 Bb3 Bb3 | Eb4:2 | F4:2 | Bb3:2 | Bb4:1 Eb5:1 | D5:1 Eb5:1 | F5:1 C5:1 | C5:1 Bb4:1 | Bb4:1 Eb5:1 | D5:1 Eb5:1 | F5:1 C5:1 | C5:1 Bb4:1 | r G4 G4 G4 | Eb4:2 | r F4 F4 F4 | D4:2 | r G4 G4 G4 | C5:2 | r G4 G4 G4 | C4:2`,
  0.5,
  2,
);

const GALOP = "C4:2 | D4 F4 E4 D4 | G4:1 G4:1 | G4 A4 E4 F4 | D4:1 D4:1 | D4 F4 E4 D4 | C4 C5 B4 A4 | G4 F4 E4 D4 | C4:2 | D4 F4 E4 D4 | G4:1 G4:1 | G4 A4 E4 F4 | D4:1 D4:1 | D4 F4 E4 D4 | C4 G4 D4 E4 | C4:2";
const GALOP_CHORDS = "C G C C G G C G C G C C G G G C";
const cancan = join(part(GALOP, 0.5, 2), part(GALOP, 0.5, 2, 5), part(GALOP, 0.5, 2, 7));

const ELISE_A = "E5 D#5 E5 B4 D5 C5 | A4:.5 r C4 E4 A4 | B4:.5 r E4 G#4 B4 | C5:.5 r E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:.5 r C4 E4 A4 | B4:.5 r E4 C5 B4 | ";
const ELISE_B = "A4:.5 r B4 C5 D5 | E5:.75 G4 F5 E5 | D5:.75 F4 E5 D5 | C5:.75 E4 D5 C5 | B4:.5 r E4 E5 D#5 | ";
const elise = part(`r:1 E5 D#5 | ${ELISE_A}A4:.5 r:.5 E5 D#5 | ${ELISE_A}${ELISE_B}${ELISE_A}${ELISE_B}${ELISE_A}A4:1.5`, 0.25, 1.5);

const HALL = "B3 C#4 D4 E4 F#4 D4 F#4:1 | F4 C#4 F4:1 E4 C4 E4:1 | B3 C#4 D4 E4 F#4 D4 F#4 B4 | A4 F#4 D4 F#4 A4:2";
const HALL_HIGH = "F#4 G#4 A#4 B4 C#5 A#4 C#5:1 | D5 A#4 D5:1 C#5 A#4 C#5:1 | F#4 G#4 A#4 B4 C#5 A#4 C#5:1 | D5 A#4 D5:1 C#5:2";
const king = join(
  part(HALL, 0.5, 4),
  part(HALL, 0.5, 4),
  part(HALL_HIGH, 0.5, 4),
  part(HALL, 0.5, 4),
  part(HALL_HIGH, 0.5, 4),
  part(HALL, 0.5, 4, 12),
  part("B4:1 r:1 B4:1 r:1 | B3 C#4 D4 E4 F#4 D4 F#4 B4 | B4:4", 0.5, 4),
);

const repeat = (text: string, times: number) => Array(times).fill(text).join(" ");

const GLASS_A = part("C5 Ab4 F4 Ab4 C5:1 Eb5:1 | Db5 Ab4 F4 Ab4 Db5:1 C5:1 | C5 Ab4 Eb4 Ab4 C5:1 Eb5:1 | Db5:.75 C5:.75 Bb4 G4:1 Bb4:1", 0.5, 4);
const GLASS_B = part("F5:1 Eb5 C5 r C5 Eb5:1 | F5:1 Ab5 F5 r Eb5 Db5:1 | C5:1 Eb5 C5 r Ab4 C5:1 | Bb4:1 C5 Bb4 G4:1 r:1", 0.5, 4);
const GLASS_C = part("Ab4:.75 Ab4:.75 C5 F5:1 Eb5:1 | F5:.75 F5:.75 Eb5 Db5:1 Ab4:1 | C5:.75 C5:.75 Eb5 Ab5:1 G5:1 | G5:.75 Eb5:.75 Bb4 Eb5:2", 0.5, 4);
const nightglass = join(GLASS_A, GLASS_A, GLASS_B, GLASS_B, GLASS_C, GLASS_A, GLASS_B, GLASS_C, part("F5:4", 1, 4));

const PASS_A = part("r G4 Eb5:1 D5 C5 r G4 | r G4 Eb5:1 D5 C5 Ab4:1 | r Ab4 F5:1 Eb5 D5 C5:1 | B4:1.5 D5 G4:1 r:1", 0.5, 4);
const PASS_B = part("C5:.75 Eb5:.75 G5 F5:1 Eb5:1 | C5:.75 Eb5:.75 G5 Ab5:1 G5:1 | Ab5:.75 G5:.75 F5 Eb5:1 C5:1 | D5:.75 F5:.75 D5 B4:1 G4:1", 0.5, 4);
const PASS_C = part("G4 C5 D5 Eb5 r Eb5 D5 C5 | G4 C5 D5 Eb5 G5:1 Eb5:1 | Ab4 C5 Eb5 F5 r F5 Eb5 C5 | B4 D5 F5 D5 G5:2", 0.5, 4);
const underpass = join(PASS_A, PASS_A, PASS_B, PASS_C, PASS_A, PASS_B, PASS_C, PASS_B, part("C5:4", 1, 4));

const LIGHT_A = part("A4 C5 E5 r C5 E5 A5:1 | G5 E5 D5 r B4 D5 G5:1 | E5 C5 A4 r C5 E5 D5:1 | B4 D5 E5 r G5 E5 B4:1", 0.5, 4);
const LIGHT_B = part("A5:.75 G5:.75 E5 C5:1 E5:1 | G5:.75 E5:.75 D5 B4:1 D5:1 | E5:.75 D5:.75 C5 A4:1 C5:1 | E5:1.5 D5 B4:2", 0.5, 4);
const LIGHT_C = part("E5 C5 | D5 B4 | C5 A4 | B4 G4:1 B4:1", 2, 4);
const firstlight = join(LIGHT_A, LIGHT_A, LIGHT_B, LIGHT_C, LIGHT_A, LIGHT_B, LIGHT_B, part("A5:4", 1, 4));

const TRAP: Groove = {
  kick: ["x.....x...x.....", "x..x......x...x."],
  snare: ["........x......."],
  hat: ["x.x.x.x.x.x.xrx.", "x.x.xrx.x.x.x.xx", "x.x.x.x.x.x.xrx.", "x.xxx.x.x.x.rrr."],
  bass: ["x.....x...x.....", "x.........8...5."],
};
const DRILL: Groove = {
  kick: ["x.....x......x..", "x.....x...x....."],
  snare: ["........x.......", "............x..."],
  hat: ["x..x..x.x..x..x.", "x..x..x.x..x.rx."],
  bass: ["x.....x...../...", "x.....8...x....."],
};
const CLUB: Groove = {
  kick: ["x...x...x...x..."],
  snare: ["....x.......x..."],
  hat: ["x.o.x.o.x.o.x.o."],
  bass: ["..x...x...x...x.", "..x...x...x..85."],
};

export const SONGS = [
  { id: "glass", name: "Nightglass", by: "Agate, 2026", pace: "Lively", bpm: [142, 142], drums: 16, per: 4, grid: 1, ...nightglass, groove: TRAP, voice: "bell", pause: [80, 96], chords: chords(`${repeat("Fm Db Ab Eb", 8)} Fm`) },
  { id: "pass", name: "Underpass", by: "Agate, 2026", pace: "Fast", bpm: [144, 144], drums: 16, per: 4, grid: 1, ...underpass, groove: DRILL, voice: "bell", pause: [64, 72], chords: chords(`${repeat("Cm Cm Ab G", 8)} Cm`) },
  { id: "light", name: "First Light", by: "Agate, 2026", pace: "Gentle", bpm: [124, 124], drums: 16, per: 4, grid: 1, ...firstlight, groove: CLUB, voice: "pluck", pause: [48, 64], chords: chords(`${repeat("F G Am Em", 7)} Am`) },
  { id: "jingle", name: "Jingle Bells", by: "James Pierpont, 1857", pace: "Gentle", bpm: [196, 196], drums: 0, per: 4, grid: 1, ...jingle, chords: chords("G G G C C D D G G G G C C D D G G G G G C G D D G G G G C G D G") },
  { id: "ode", name: "Ode to Joy", by: "Beethoven, 1824", pace: "Gentle", bpm: [138, 138], drums: 16, per: 4, grid: 1, ...ode, chords: chords("D A D A D A D D A A D A D A D D A A D A D A D D") },
  { id: "fifth", name: "Fifth Symphony", by: "Beethoven, 1808", pace: "Lively", bpm: [152, 152], drums: 28, per: 2, grid: 1, ...fifth, chords: chords("Cm Cm Cm G G G Cm Cm Cm Cm G G G G G Cm G Cm G Cm G Fm Fm Bb Bb Eb Bb Bb Eb Bb F Bb Eb Bb F Bb Cm Cm G G G Cm G Cm") },
  { id: "cancan", name: "Can-Can", by: "Offenbach, 1858", pace: "Lively", bpm: [150, 176], drums: 0, per: 2, grid: 1, ...cancan, chords: [...chords(GALOP_CHORDS), ...chords(GALOP_CHORDS, 5), ...chords(GALOP_CHORDS, 7)] },
  { id: "elise", name: "Für Elise", by: "Beethoven, 1810", pace: "Fast", bpm: [72, 72], drums: 12, per: 1.5, grid: 0.5, ...elise, chords: chords("Am Am Am E Am Am Am E Am Am Am E Am Am Am E Am C G Am E Am Am E Am Am Am E Am C G Am E Am Am E Am Am Am E Am") },
  { id: "king", name: "Mountain King", by: "Grieg, 1875", pace: "Fast", bpm: [104, 196], drums: 32, per: 4, grid: 1, walking: true, ...king, chords: chords("B B B B B B B B F# F# F# F# B B B B F# F# F# F# B B B B B B B") },
] as const satisfies readonly (Omit<Song, "id"> & { id: string })[];

export type SongId = (typeof SONGS)[number]["id"];

const BY_ID = new Map<string, Song>(SONGS.map((s) => [s.id, s as Song]));

export function songOf(id: unknown): Song | undefined {
  return typeof id === "string" ? BY_ID.get(id) : undefined;
}

/** Seconds from the start of a song to a beat. A song is steady or gets faster all the way through. */
export function secondsAt(song: Pick<Song, "bpm" | "beats">, beat: number): number {
  const [from, to] = song.bpm;
  const k = (to - from) / song.beats;
  return k ? (60 / k) * Math.log((from + k * beat) / from) : (beat * 60) / from;
}

export const lengthOf = (song: Song) => secondsAt(song, song.beats);
