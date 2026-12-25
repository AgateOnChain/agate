"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { getGame, saveGame } from "@/lib/client/storage";
import { handIn, messageOf, startRun } from "@/lib/client/play";
import type { ScoreResponse } from "@/lib/play/api";
import { NAME_MAX } from "@/lib/play/name";
import { clearAt, cleared, LAYERS, layersOf, LEVELS, lockedBy, RULES, type Best, type Level, type Stage as SongStage } from "@/lib/play/score";
import { SONGS, type Song } from "@/lib/play/songs";
import { Band } from "./band";
import { Rock, type Lie } from "./rock";
import { SongRun, type RunResult } from "./run";
import styles from "./Stage.module.css";
import { useGame } from "./useGame";

const count = (n: number) => n.toLocaleString("en-US");
/** Notes that go together whatever the order, for hitting the stone without a song. */
const FREE = [55, 57, 59, 62, 64, 67, 69, 71, 74];

/** The same width at which Stage.module.css puts the songs under the stone. */
const wide = () => !window.matchMedia("(max-width: 860px)").matches;

/** Beside the songs on a wide screen, above them on a narrow one. */
const RESTING: Lie = (w, h) => (wide() ? { x: w * 0.71, y: h / 2, size: Math.min(w * 0.56, h * 1.02) } : { x: w / 2, y: h * 0.5, size: Math.min(w, h) * 0.97 });
const PLAYING: Lie = (w, h) => ({ x: w / 2, y: h / 2 + (wide() ? 0 : 30), size: Math.min(w, h) });

/** Where a key hits the stone. */
const anywhere = () => [(Math.random() - 0.5) * 600, (Math.random() - 0.5) * 300] as const;

interface End {
  song: Song;
  level: Level;
  result: RunResult;
  /** The points this browser had for this song and level before. */
  before?: number;
  /** The level this run opened. */
  opened?: Level;
  ticket: Promise<string>;
}

/** "lost" is a run that never got a ticket, so handing it in again cannot help. */
type Sent = { state: "idle" | "sending" } | { state: "failed" | "lost"; message: string } | { state: "done"; answer: ScoreResponse };

/** Takes everything but one element out of reach while that element fills the screen. Gives back the way to undo it. */
function alone(element: HTMLElement): () => void {
  const quiet: HTMLElement[] = [];
  for (let e: HTMLElement | null = element; e && e !== document.body; e = e.parentElement) {
    for (const other of e.parentElement?.children ?? []) {
      if (other !== e && other instanceof HTMLElement && !other.inert) {
        other.inert = true;
        quiet.push(other);
      }
    }
  }
  document.documentElement.style.overflow = "hidden";
  return () => {
    for (const other of quiet) other.inert = false;
    document.documentElement.style.overflow = "";
  };
}

export function Stage({ onCounted }: { onCounted: () => void }) {
  const game = useGame();
  const [level, setLevel] = useState<Level>("easy");
  const [phase, setPhase] = useState<"songs" | "playing" | "end">("songs");
  const [loaded, setLoaded] = useState<"loading" | "ready" | "failed">("loading");
  const [score, setScore] = useState({ points: 0, row: 0, begun: false });
  const [end, setEnd] = useState<End | null>(null);
  const [sent, setSent] = useState<Sent>({ state: "idle" });
  const [problem, setProblem] = useState("");

  const stage = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const rock = useRef<Rock | null>(null);
  const run = useRef<SongRun | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const free = useRef<Band | null>(null);

  useEffect(() => {
    const r = new Rock(canvas.current!, window.matchMedia("(prefers-reduced-motion: reduce)").matches, (ok) => setLoaded(ok ? "ready" : "failed"));
    rock.current = r;
    r.lie(RESTING);
    const resize = new ResizeObserver(() => r.fit());
    resize.observe(canvas.current!);
    return () => {
      resize.disconnect();
      run.current?.stop();
      r.end();
      void audio.current?.close();
      audio.current = null;
      free.current = null;
    };
  }, []);

  const sound = () => {
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state !== "running") void audio.current.resume();
      return audio.current;
    } catch {
      return null;
    }
  };

  const hand = useCallback(
    async (e: End, name?: string) => {
      setSent({ state: "sending" });
      try {
        const { key } = getGame();
        const answer = await handIn({ run: await e.ticket, hits: e.result.hits, ...(key ? { key } : {}), name: name ?? getGame().name });
        saveGame({ name: answer.name, ...(answer.key ? { key: answer.key } : {}) });
        setSent({ state: "done", answer });
        onCounted();
      } catch (err) {
        setSent({ state: "failed", message: messageOf(err) });
      }
    },
    [onCounted],
  );

  function start(song: Song, level: Level) {
    const first = lockedBy(getGame().best, song.id, level);
    if (first) {
      setProblem(`Reach ${count(clearAt(first))} points on ${RULES[first].name} to open ${song.name} on ${RULES[level].name}.`);
      return;
    }
    setLevel(level);
    const a = sound();
    const r = rock.current;
    if (!a || !r) {
      setProblem("This browser gives the page no sound, so songs cannot be played here.");
      return;
    }
    run.current?.stop();
    setProblem("");
    setScore({ points: 0, row: 0, begun: false });
    setEnd(null);
    setSent({ state: "idle" });
    setPhase("playing");
    const stage: SongStage = `${song.id}-${level}`;
    const ticket = startRun(song.id, level);
    // A copy without a ranking gives none. That is said at the end, not while someone plays.
    ticket.catch((err) => setSent({ state: "lost", message: messageOf(err) }));
    run.current = new SongRun({
      song,
      level,
      audio: a,
      rock: r,
      late: getGame().late,
      onScore: (points, row) => setScore({ points, row, begun: true }),
      onTime: (share) => {
        if (bar.current) bar.current.style.transform = `scaleX(${share})`;
      },
      onEnd: (result) => {
        run.current = null;
        const saved = getGame();
        const before = saved.best[stage];
        const best = { ...saved.best, ...(result.points > (before ?? 0) ? { [stage]: result.points } : {}) };
        const opened = LEVELS.find((l) => lockedBy(saved.best, song.id, l) && !lockedBy(best, song.id, l));
        const done: End = { song, level, result, before, opened, ticket };
        saveGame({
          best,
          ...(result.shift ? { late: Math.max(-100, Math.min(350, saved.late + result.shift)) } : {}),
        });
        setEnd(done);
        setPhase("end");
        if (saved.key && result.hits.length) {
          ticket.then(
            () => hand(done),
            () => {},
          );
        }
      },
    });
  }

  const leave = useCallback(() => {
    run.current?.stop();
    run.current = null;
    rock.current?.reset();
    if (rock.current) rock.current.hammer = null;
    setPhase("songs");
  }, []);

  // While a song runs or its result is shown, the stage fills the screen and nothing else can be reached.
  const open = phase !== "songs";
  useEffect(() => {
    if (!open) return;
    const songs = stage.current!;
    const undo = alone(songs);
    return () => {
      undo();
      // The button that started the song is gone, so the list takes the focus again.
      songs.querySelector<HTMLElement>("li button")?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    const r = rock.current;
    if (!r) return;
    if (phase === "songs") r.lie(RESTING);
    if (phase === "playing") {
      r.lie(PLAYING);
      pad.current?.focus({ preventScroll: true });
    }
    if (phase === "end") {
      again.current?.focus({ preventScroll: true });
      // The stone takes the room the result leaves it.
      const place: Lie = (w, h) => {
        if (wide()) return { x: w * 0.27, y: h / 2, size: Math.min(w * 0.5, h * 0.86) };
        const room = h - (panel.current?.offsetHeight ?? h / 2);
        return { x: w / 2, y: Math.max(90, room / 2), size: Math.max(150, Math.min(w, room - 12)) };
      };
      r.lie(place);
      const resize = new ResizeObserver(() => r.fit());
      if (panel.current) resize.observe(panel.current);
      return () => resize.disconnect();
    }
  }, [phase]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return leave();
      if (phase !== "playing" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length !== 1 && e.key !== "Enter") return;
      if (document.activeElement !== pad.current && document.activeElement !== document.body) return;
      e.preventDefault();
      run.current?.hit(null, e.timeStamp);
    };
    const hidden = () => document.hidden && phase === "playing" && leave();
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [open, phase, leave]);

  /** Without a song, the stone answers with a note: higher the further to the right it is hit. */
  function knock(x: number, y: number) {
    const a = sound();
    const r = rock.current;
    if (!r) return;
    const far = Math.hypot(x, y) / 380;
    if (far > 1) [x, y] = [x / far, y / far];
    if (a) {
      free.current ??= new Band(a);
      free.current.stone(FREE[Math.max(0, Math.min(FREE.length - 1, Math.floor(((x + 380) / 760) * FREE.length)))], a.currentTime, 0.9, 0.6);
    }
    r.star(x, y);
    r.burst(x, y, 9, false);
    r.hit(0.6);
  }

  function down(e: PointerEvent) {
    const r = rock.current;
    if (e.button || !r) return;
    const where = r.at(e.clientX, e.clientY);
    r.hammer = where;
    if (run.current) run.current.hit(where, e.nativeEvent.timeStamp);
    else if (phase === "songs") knock(...where);
  }

  function move(e: PointerEvent) {
    const r = rock.current;
    if (!r || e.pointerType !== "mouse") return;
    r.hammer = r.at(e.clientX, e.clientY);
    r.wake();
  }

  function away(e: PointerEvent) {
    const r = rock.current;
    if (!r || (e.type === "pointerup" && e.pointerType === "mouse")) return;
    r.hammer = null;
    r.wake();
  }

  /** The harder level, once this one is cleared. */
  const next = end && cleared(game.best, end.song.id, end.level) ? LEVELS[LEVELS.indexOf(end.level) + 1] : undefined;

  return (
    <section ref={stage} className={`ground ${styles.stage}`} data-phase={phase} aria-label="The game">
      <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
      <button
        ref={pad}
        type="button"
        className={styles.pad}
        aria-label={phase === "playing" ? "Hit the stone. Any key works too." : "Hit the stone"}
        hidden={phase === "end"}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={away}
        onPointerCancel={away}
        onPointerLeave={away}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => e.detail === 0 && phase === "songs" && knock(...anywhere())}
      />

      {phase === "songs" && (
        <div className={styles.songs}>
          <div>
            <h1 className="t-section">Play the stone open</h1>
            <p className={styles.lead}>Pick a song and hit each mark when its ring closes. You play the melody, and the stone opens layer by layer.</p>
          </div>
          <div>
            <div className={styles.levels} role="group" aria-label="Difficulty">
              {LEVELS.map((l) => (
                <button key={l} type="button" aria-pressed={level === l} onClick={() => {
                    setLevel(l);
                    setProblem("");
                  }}>
                  {RULES[l].name}
                </button>
              ))}
            </div>
            <p className={styles.note} role="status">
              {loaded === "failed" ? "The stone could not be loaded. Check your connection and open the page again." : problem || `${RULES[level].name} pays up to ${count(RULES[level].most)} points a song. Use sound. A mouse, a finger or any key will do.`}
            </p>
            <ul className={styles.list}>
              {SONGS.map((s) => {
                const best = game.best[`${s.id}-${level}`];
                const locked = lockedBy(game.best, s.id, level);
                return (
                  <li key={s.id}>
                    <button type="button" disabled={loaded === "failed"} aria-disabled={locked ? true : undefined} onClick={() => start(s, level)}>
                      <strong>{s.name}</strong>
                      <span>
                        {s.by}. {s.pace}
                      </span>
                      <em className="num">{locked ? `Clear ${RULES[locked].name} first` : best ? count(best) : "Play"}</em>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {phase === "playing" && (
        <div className={styles.hud}>
          <span ref={bar} className={styles.bar} />
          <div>
            <strong className="num">{count(score.points)}</strong>
            <span>{!score.begun ? "Hit each mark when its ring closes." : score.row > 3 ? `${score.row} in a row` : ""}</span>
          </div>
          <button type="button" className="btn btn-primary" onClick={leave}>
            Stop
          </button>
        </div>
      )}

      {phase === "end" && end && (
        <section ref={panel} className={styles.end} aria-live="polite">
          <h2 className="t-section">{layersOf(end.result.accuracy) === LAYERS ? "You played it open." : `${layersOf(end.result.accuracy)} of ${LAYERS} layers open`}</h2>
          <p>
            {end.song.name}, {RULES[end.level].name}: <strong className="num">{count(end.result.points)}</strong> points
            {end.before && end.result.points > end.before ? ", your new best" : ""}. {end.result.perfect} perfect, {end.result.close} close, {end.result.missed} missed, {end.result.streak} in a row.
          </p>
          {end.result.shift && (
            <p className={styles.small}>
              You were steadily {Math.abs(end.result.shift)} ms {end.result.shift > 0 ? "late" : "early"}. That is often the speaker, so the marks follow it from now on.
            </p>
          )}
          <Next end={end} best={game.best} />
          <Standing sent={sent} hasHits={end.result.hits.length > 0} known={Boolean(game.key)} onName={(name) => void hand(end, name)} onRetry={() => void hand(end)} />
          <div className={styles.actions}>
            <button ref={again} type="button" className="btn btn-primary" onClick={() => start(end.song, end.level)}>
              Play again
            </button>
            {next && (
              <button type="button" className="btn btn-line" onClick={() => start(end.song, next)}>
                Play it on {RULES[next].name}
              </button>
            )}
            <button type="button" className="btn btn-line" onClick={leave}>
              Songs and ranking
            </button>
            <CopyResult text={`I played ${end.song.name} on a stone, on ${RULES[end.level].name}: ${count(end.result.points)} points, ${end.result.streak} hits in a row.`} />
          </div>
        </section>
      )}
    </section>
  );
}

/** Whether the run cleared its level, and what is still missing. */
function Next({ end, best }: { end: End; best: Best }) {
  if (end.opened) return <p>{RULES[end.opened].name} is open now. It pays up to {count(RULES[end.opened].most)} points.</p>;
  const locked = LEVELS[LEVELS.indexOf(end.level) + 1];
  if (!locked || !lockedBy(best, end.song.id, locked)) return null;
  return (
    <p>
      {count(clearAt(end.level))} points open {RULES[locked].name}.
    </p>
  );
}

/** What became of the run in the ranking, or the way into it. */
function Standing({ sent, hasHits, known, onName, onRetry }: { sent: Sent; hasHits: boolean; known: boolean; onName: (name: string) => void; onRetry: () => void }) {
  const [name, setName] = useState("");
  if (!hasHits) return null;
  if (sent.state === "done") {
    const { best, total, round, points } = sent.answer;
    return (
      <p className={styles.standing}>
        <strong>{best.place === 1 ? "First place on this song." : `Place ${count(best.place)} on this song${points < best.points ? `, with your best of ${count(best.points)}` : ""}.`}</strong>{" "}
        {round ? (round.place === 1 ? "You lead this round." : `Place ${count(round.place)} in this round.`) : total.place === 1 ? "You lead the ranking of all songs." : `Place ${count(total.place)} over all songs.`}
      </p>
    );
  }
  if (sent.state === "lost") return <p className={styles.standing}>{sent.message} Your points are kept in this browser.</p>;
  if (known) {
    return (
      <p className={styles.standing}>
        {sent.state === "failed" ? (
          <>
            {sent.message}{" "}
            <button type="button" className="link" onClick={onRetry}>
              Send it again
            </button>
          </>
        ) : (
          "Sending your run to the ranking."
        )}
      </p>
    );
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) onName(name);
  };
  return (
    <form className={styles.name} onSubmit={submit}>
      <label htmlFor="player-name">Pick a name to enter the ranking</label>
      <div>
        <input id="player-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} aria-describedby="player-name-note" />
        <button className="btn btn-primary" disabled={sent.state === "sending" || !name.trim()}>
          Save my score
        </button>
      </div>
      <p id="player-name-note" className={styles.small} role="status">
        {sent.state === "failed" ? sent.message : sent.state === "sending" ? "Sending your run." : "The name and your points are public. There is no password: this browser keeps your entry."}
      </p>
    </form>
  );
}

function CopyResult({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "shown">("idle");
  const full = () => `${text} ${window.location.origin}/play`;
  if (state === "shown") return <p className={styles.small}>{full()}</p>;
  return (
    <button
      type="button"
      className="btn btn-line"
      onClick={() =>
        navigator.clipboard.writeText(full()).then(
          () => setState("copied"),
          () => setState("shown"),
        )
      }
    >
      {state === "copied" ? "Copied" : "Copy result"}
    </button>
  );
}
