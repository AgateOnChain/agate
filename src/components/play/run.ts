import { mulberry32 } from "@/lib/agate/shape";
import { chartOf, gradeOf, LAYERS, OPEN_AT, pointsOf, reachOf, resultOf, RULES, type Hit, type Level, type Mark, type Result } from "@/lib/play/score";
import { lengthOf, secondsAt, type Song } from "@/lib/play/songs";
import { Band } from "./band";
import type { Point, Rock } from "./rock";

/*
 * One song on the stone. The player is the lead instrument: a note only sounds when its mark is hit.
 * Time is read from the audio clock, because that is the one the ear follows.
 */

const TAU = Math.PI * 2;
const INK = "#1f1814";
const LIGHT = "#fff6ec";
const LATER = "#e2a873";
const LINE = "#ffc48c";
/** Radius of a mark in the stone's units, and how far from its middle a hit may land. */
const MARK = 60;
const AIM = MARK * 2.3;
const COUNT_IN = 4;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export interface Spot extends Mark {
  x: number;
  y: number;
  done: boolean;
  missed: boolean;
}

/** Lays the marks on a path over the stone that turns with the melody. Long notes lie further apart. */
export function lay(marks: Mark[]): Spot[] {
  const random = mulberry32(90210);
  let [x, y, angle, side] = [-120, 60, -0.4, 1];
  return marks.map((m, i) => {
    const before = marks[i - 1];
    if (before) {
      const d = clamp((m.at - before.at) * 480, 92, 285);
      if (m.midi !== before.midi) side = Math.sign(m.midi - before.midi);
      angle += side * (0.45 + random() * 0.5);
      for (let k = 0; k < 40 && Math.hypot(x + Math.cos(angle) * d, y + Math.sin(angle) * d) >= 300; k++) angle += side * 0.22;
      x += Math.cos(angle) * d;
      y += Math.sin(angle) * d;
      const far = Math.max(1, Math.hypot(x, y) / 300);
      x /= far;
      y /= far;
    }
    return { ...m, x, y, done: false, missed: false };
  });
}

export interface RunResult extends Result {
  hits: Hit[];
  /** The player was steadily late or early by this many milliseconds, which should be made up for from now on. */
  shift?: number;
}

export interface RunOptions {
  song: Song;
  level: Level;
  audio: AudioContext;
  rock: Rock;
  /** What earlier runs showed about the delay of this player's speaker, in milliseconds. */
  late: number;
  /** After every hit and miss. */
  onScore: (points: number, row: number) => void;
  /** With every picture, how much of the song is over, from 0 to 1. */
  onTime: (share: number) => void;
  onEnd: (result: RunResult) => void;
}

export class SongRun {
  private band: Band;
  /** The song at the speed of the level. */
  private song: Song;
  private spots: Spot[];
  private rest: Mark[];
  private hits: Hit[] = [];
  private worth = 0;
  private row = 0;
  private streak = 0;
  /** The first mark that is neither hit nor over. */
  private next = 0;
  private closed = false;

  /** When the first beat falls, on the audio clock. */
  private start: number;
  /** The audio clock minus the page clock, smoothed. */
  private drift: number;
  private ticks = 0;
  private step = 0;
  private played = 0;
  private timer: ReturnType<typeof setInterval>;

  /** How long a mark is seen before its moment, and how far a hit may be off, in seconds. */
  private lead: number;
  private reach: number;
  private beat: number;

  constructor(private o: RunOptions) {
    const { level, audio, rock } = o;
    const { song, marks, rest } = chartOf(o.song, level);
    this.song = song;
    this.band = new Band(audio);
    this.spots = lay(marks);
    this.rest = rest;
    this.lead = RULES[level].ahead;
    this.reach = reachOf(level) / 1000;
    this.beat = secondsAt(song, song.grid);
    this.start = audio.currentTime + Math.max(1.6, COUNT_IN * this.beat + 0.5);
    this.drift = audio.currentTime - performance.now() / 1000;
    this.timer = setInterval(() => audio.state === "running" && this.accompany(), 40);
    rock.reset();
    rock.overlay = (g, z) => this.draw(g, z);
    rock.wake();
  }

  /** Song time at a moment of the page clock, as the ear hears it. */
  private clock(ms: number): number {
    const { audio, late } = this.o;
    const delay = clamp(audio.outputLatency || audio.baseLatency || 0, 0, 0.4);
    return (ms - late) / 1000 + this.drift - this.start - delay;
  }

  private sync() {
    const d = this.o.audio.currentTime - performance.now() / 1000;
    this.drift = Math.abs(d - this.drift) > 0.08 ? d : this.drift + (d - this.drift) * 0.05;
  }

  /** Hands the next moments to the audio clock: the count, the accompaniment and the notes that play by themselves. */
  private accompany() {
    const { song } = this;
    const { audio } = this.o;
    const until = audio.currentTime + 0.18;
    for (; this.ticks < COUNT_IN; this.ticks++) {
      const t = this.start - (COUNT_IN - this.ticks) * this.beat;
      if (t >= until) break;
      this.band.tick(t, this.ticks === 0);
    }
    for (; this.played < this.rest.length; this.played++) {
      const m = this.rest[this.played];
      if (this.start + m.at >= until) break;
      this.band.own(song, m, Math.max(audio.currentTime, this.start + m.at));
    }
    for (; ; this.step++) {
      const beat = (this.step * song.grid) / 2;
      const t = this.start + secondsAt(song, beat);
      if (beat >= song.beats || t > until) break;
      this.band.accompany(song, this.step, t, secondsAt(song, beat + song.grid) - secondsAt(song, beat));
    }
  }

  /** A hit at a point of the stone, or with a key, which needs no aim. `ms` is its moment on the page clock. */
  hit(where: Point | null, ms: number) {
    if (this.closed) return;
    const { rock, audio, level } = this.o;
    const t = this.clock(ms);
    // Marks can come closer than a hit may be off, so it belongs to the nearest one.
    let index = -1;
    for (let i = this.next; i < this.spots.length && this.spots[i].at <= t + this.reach; i++) {
      const s = this.spots[i];
      if (s.done || s.at < t - this.reach || (where && Math.hypot(s.x - where[0], s.y - where[1]) >= AIM)) continue;
      if (index < 0 || Math.abs(s.at - t) < Math.abs(this.spots[index].at - t)) index = i;
    }
    const spot: Spot | undefined = this.spots[index];
    if (!where) rock.hammer = spot ? [spot.x, spot.y] : (rock.hammer ?? [0, 0]);
    const late = spot ? Math.round((t - spot.at) * 1000) : 0;
    const grade = spot && gradeOf(late, level);
    rock.hit(grade ? 0.22 : 0);
    if (!grade) return this.band.miss(audio.currentTime);

    // Whoever hits this mark has let the ones before it go.
    for (let i = this.next; i < index; i++) if (!this.spots[i].done) this.miss(this.spots[i]);
    this.hits.push([index, late]);
    this.band.lead(this.song, spot.midi, audio.currentTime, 1, spot.hold);
    navigator.vibrate?.(8);
    const before = this.spots[index - 1];
    if (before && !before.missed) rock.crack([before.x, before.y], [spot.x, spot.y]);
    else rock.star(spot.x, spot.y);
    rock.burst(spot.x, spot.y, 5, grade.worth === 1);
    this.judge(spot, grade.worth, grade.worth === 1 ? "Perfect" : late < 0 ? "Early" : "Late");
  }

  private miss(spot: Spot) {
    spot.missed = true;
    this.judge(spot, 0, "Missed");
  }

  private judge(spot: Spot, worth: number, word: string) {
    const { rock, level, onScore } = this.o;
    spot.done = true;
    this.worth += worth;
    this.row = worth ? this.row + 1 : 0;
    this.streak = Math.max(this.streak, this.row);
    rock.layer = Math.min(LAYERS - 0.6, (LAYERS * this.worth) / this.spots.length / OPEN_AT);
    rock.say(spot.x, spot.y - 30, word, worth === 1);
    onScore(pointsOf(this.worth, this.streak, this.spots.length, level), this.row);
  }

  private draw(g: CanvasRenderingContext2D, textScale: number): boolean {
    if (this.closed) return false;
    this.sync();
    const { song } = this;
    const { rock } = this.o;
    const t = this.clock(performance.now());
    for (; this.next < this.spots.length; this.next++) {
      const s = this.spots[this.next];
      if (s.done) continue;
      if (s.at >= t - this.reach) break;
      this.miss(s);
    }
    this.o.onTime(clamp(t / lengthOf(song), 0, 1));

    const ahead = this.spots.slice(this.next);
    rock.pulse = rock.calm ? 0 : 0.012 * Math.max(0, ...ahead.slice(0, 2).map((s) => Math.exp(-Math.abs(t - s.at) * 16)));
    this.drawMarks(
      g,
      ahead.filter((s) => !s.done && s.at < t + this.lead),
      t,
      MARK * clamp(textScale * 0.62, 1, 1.25),
    );
    if (t > lengthOf(song) + 0.7) this.finish();
    return true;
  }

  private drawMarks(g: CanvasRenderingContext2D, seen: Spot[], t: number, size: number) {
    const stroke = (colour: string, width: number) => {
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.stroke();
    };
    const disc = (s: Spot, r: number, colour: string) => {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(s.x, s.y, r, 0, TAU);
      g.fill();
    };
    g.save();
    g.lineCap = "round";
    for (let i = 1; i < seen.length; i++) {
      g.globalAlpha = 0.8 * clamp((t + this.lead - seen[i].at) / 0.25, 0, 1);
      g.beginPath();
      g.moveTo(seen[i - 1].x, seen[i - 1].y);
      g.lineTo(seen[i].x, seen[i].y);
      stroke(INK, 13);
      stroke(LINE, 5);
    }
    // The next mark lies on top, so the later ones are drawn first.
    for (let i = seen.length - 1; i >= 0; i--) {
      const s = seen[i];
      const wait = clamp((s.at - t) / this.lead, 0, 1);
      const colour = i === 0 ? LIGHT : LATER;
      g.globalAlpha = clamp((1 - wait) * 4, 0, 1);
      disc(s, size + 9, INK);
      disc(s, size, colour);
      disc(s, 9, INK);
      g.beginPath();
      g.arc(s.x, s.y, size + 9 + wait * 150, 0, TAU);
      stroke(INK, 17);
      stroke(colour, 9);
    }
    g.restore();
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    this.band.end();
    this.o.rock.overlay = null;
    this.o.rock.pulse = 0;
  }

  private finish() {
    this.stop();
    const { rock, level, onEnd } = this.o;
    const result = resultOf(this.spots.length, this.hits, level);
    if (result.accuracy >= OPEN_AT) rock.layer = LAYERS;
    rock.hammer = null;
    onEnd({ ...result, hits: this.hits, shift: this.shift() });
  }

  /** Being late every time by the same amount is the speaker, not the player. */
  private shift(): number | undefined {
    const late = this.hits.map((h) => h[1]).sort((a, b) => a - b);
    if (late.length <= 20) return undefined;
    const middle = late[late.length >> 1];
    const spread = late[Math.floor(late.length * 0.8)] - late[Math.floor(late.length * 0.2)];
    return Math.abs(middle) > 25 && spread < 120 ? middle : undefined;
  }
}
