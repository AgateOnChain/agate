import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { boardOf, gradeOf, marksOf, type Hit, type Level, type SongBoard } from "@/lib/play/score";
import { lengthOf, type Song } from "@/lib/play/songs";

/*
 * What stands between the ranking and made-up scores. A run gets a signed ticket when it starts. The score
 * is worked out here from the single hits, and the ticket has to be at least as old as the song is long.
 * It stops made-up numbers, replays and simple scripts. A patient program that plays like a person passes,
 * which is why the hits of every best run are kept for someone to look at.
 */

/** How long after its start a run can still be handed in: the longest song and time to think of a name. */
const TICKET_MS = 30 * 60_000;
/** The ticket may arrive after the first bar is already running. */
const SLACK_MS = 3000;

const sign = (text: string, secret: string) => createHmac("sha256", secret).update(text).digest("base64url");

export function ticketFor(board: SongBoard, secret: string, now = Date.now()): string {
  const text = `${board}.${now.toString(36)}.${randomBytes(9).toString("base64url")}`;
  return `${text}.${sign(text, secret)}`;
}

export interface Ticket {
  id: string;
  song: Song;
  level: Level;
  board: SongBoard;
  started: number;
}

export function readTicket(raw: unknown, secret: string): Ticket | null {
  if (typeof raw !== "string" || raw.length > 200) return null;
  const cut = raw.lastIndexOf(".");
  const [text, mark] = [raw.slice(0, cut), raw.slice(cut + 1)];
  const wanted = Buffer.from(sign(text, secret));
  const given = Buffer.from(mark);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  const [board, started, id] = text.split(".");
  const [song, level] = board.split("-");
  const played = boardOf(song, level);
  return played && { ...played, id, started: parseInt(started, 36) };
}

/** Reads the hits of a run and says what is wrong with them, if anything. */
export function checkRun(ticket: Ticket, raw: unknown, now = Date.now()): { hits: Hit[]; marks: number } | { problem: string } {
  const { marks } = marksOf(ticket.song, ticket.level);
  const age = now - ticket.started;
  if (age > TICKET_MS) return { problem: "This run is too old to be counted. Play it again." };
  if (age < lengthOf(ticket.song) * 1000 - SLACK_MS) return { problem: "This run ended before the song did, so it does not count." };

  if (!Array.isArray(raw) || raw.length > marks.length) return { problem: "This run could not be read." };
  const seen = new Set<number>();
  for (const hit of raw) {
    if (!Array.isArray(hit) || hit.length !== 2 || !hit.every(Number.isInteger)) return { problem: "This run could not be read." };
    const [mark, late] = hit as Hit;
    if (mark < 0 || mark >= marks.length || seen.has(mark) || !gradeOf(late, ticket.level)) return { problem: "This run could not be read." };
    seen.add(mark);
  }
  const hits = (raw as Hit[]).slice().sort((a, b) => a[0] - b[0]);
  if (!hits.length) return { problem: "A run without a single hit has no place in the ranking." };
  if (tooEven(hits)) return { problem: "These hits are more even than hands can be, so the run does not count." };
  return { hits, marks: marks.length };
}

/** Nobody hits twenty marks within the same two or three milliseconds. Practised drummers spread over about ten. */
function tooEven(hits: Hit[]): boolean {
  if (hits.length < 20) return false;
  const mean = hits.reduce((s, h) => s + h[1], 0) / hits.length;
  return Math.sqrt(hits.reduce((s, h) => s + (h[1] - mean) ** 2, 0) / hits.length) < 3;
}

/** Two people never play the same run to the millisecond. */
export const fingerprint = (board: SongBoard, hits: Hit[]) => createHash("sha256").update(`${board} ${hits.join(" ")}`).digest("base64url").slice(0, 22);
