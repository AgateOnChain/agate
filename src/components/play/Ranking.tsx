"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { changePlayer, deletePlayer, messageOf, readBoard } from "@/lib/client/play";
import { clearGame, saveGame } from "@/lib/client/storage";
import type { BoardResponse, PlayerResponse, RoundInfo } from "@/lib/play/api";
import { ROUND_HOURS } from "@/lib/play/rounds";
import { LEVELS, RULES, type Board } from "@/lib/play/score";
import { SONGS } from "@/lib/play/songs";
import tiles from "@/components/Tiles.module.css";
import styles from "./Ranking.module.css";
import { useGame } from "./useGame";

const count = (n: number) => n.toLocaleString("en-US");
const title = (board: Board) => SONGS.find((s) => s.id === board)?.name ?? (board === "round" ? "This round" : "All songs");
/** The end of a round on the visitor's own clock. */
const moment = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });

type Read = { board: Board; answer?: BoardResponse; problem?: string };

/** The public ranking: the leader large, everyone else in rows, and the player's own entry. */
export function Ranking({ counted }: { counted: number }) {
  const game = useGame();
  const [board, setBoard] = useState<Board>("round");
  const [read, setRead] = useState<Read | null>(null);
  const [changes, setChanges] = useState(0);
  // Known from the first answer on, so that the round stays in the list while another ranking is looked at.
  const [round, setRound] = useState<RoundInfo | null>(null);

  useEffect(() => {
    let current = true;
    readBoard(board).then(
      (answer) => {
        if (!current) return;
        // Without a contest the answer to "round" is the ranking of all songs.
        if (answer.board !== board) setBoard(answer.board);
        if (answer.round) setRound(answer.round);
        setRead({ board: answer.board, answer });
      },
      (err) => current && setRead({ board, problem: messageOf(err) }),
    );
    return () => {
      current = false;
    };
  }, [board, counted, changes]);

  const now = read?.board === board ? read : null;
  const answer = now?.answer;
  const [first, ...others] = answer?.rows ?? [];

  return (
    <section aria-labelledby="ranking-title" className={styles.section}>
      <header className={styles.head}>
        <h2 id="ranking-title" className="t-section">
          Ranking
        </h2>
        <label className={styles.pick}>
          <span className="visually-hidden">Which ranking</span>
          <select value={board} onChange={(e) => setBoard(e.target.value as Board)}>
            {([...(round || board === "round" ? ["round"] : []), "all", ...SONGS.map((s) => s.id)] as Board[]).map((b) => (
              <option key={b} value={b}>
                {title(b)}
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className={styles.grid}>
        <div className={`${tiles.tile} ${tiles.brown} ${styles.leader}`} aria-live="polite">
          {first ? (
            <>
              <p>{board === "round" ? "Leads this round" : board === "all" ? "Leads the ranking" : `Leads on ${title(board)}`}</p>
              <strong className={styles.leaderName}>{first.name}</strong>
              <p className={styles.leaderPoints}>
                <span className="num">{count(first.points)}</span> points{answer && answer.players > 1 ? `, first of ${count(answer.players)} players` : ""}
              </p>
            </>
          ) : (
            <>
              <strong className={styles.leaderName}>{answer ? (answer.open ? "First place is free" : "No ranking here") : now?.problem ? "No answer" : "\u00a0"}</strong>
              <p className={styles.leaderPoints}>
                {now?.problem ?? (answer ? (answer.open ? "Play a song, pick a name, and yours stands here." : "This copy of Agate keeps no ranking. Your best runs stay in this browser.") : "Reading the ranking.")}
              </p>
            </>
          )}
          {answer?.round && (
            <p className={styles.prize}>
              <strong className="num">{answer.round.prize}</strong> for first place on {moment(answer.round.ends)}
            </p>
          )}
        </div>

        <div className={styles.rest}>
          {others.length > 0 ? (
            <ol className={styles.rows} start={2} tabIndex={0} aria-label={`${title(board)}, from second place`}>
              {others.map((r, i) => (
                <li key={r.name} data-own={r.name === game.name || undefined}>
                  <span className="num">{i + 2}</span>
                  <strong>{r.name}</strong>
                  <span className="num">{count(r.points)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.empty}>{first ? "Nobody else is on this ranking yet." : "Everyone after the first stands here."}</p>
          )}
        </div>
      </div>

      <div className={styles.facts}>
        <div>
          <h3>How points work</h3>
          <p>
            The harder the level, the more a run can earn: {LEVELS.map((l) => `${count(RULES[l].most)} on ${RULES[l].name}`).join(", ")}. Four fifths are for hitting the marks closely, one fifth is for the longest row without a miss. Your best run of each song counts, on whatever level.
          </p>
        </div>
        <div>
          <h3>What keeps it fair</h3>
          <p>The server works out every score itself, from the single hits of a run. It turns down runs that are too short, too even for a hand or played before. The best runs are looked at again before any prize.</p>
        </div>
        <div>
          <h3>Prizes</h3>
          {round ? (
            <p>
              Every {ROUND_HOURS} hours a round starts from zero, and whoever leads at its end wins. The amount follows the fees that came in and is fixed when a round begins. Save a {round.prize.endsWith("BTC") ? "Bitcoin" : "Solana"} address in
              your entry, and the prize is sent there after a look at your runs. Every person has one entry and plays by hand. If a program played, the next player wins. Agate never asks you to connect a wallet, sign anything or pay to play.
            </p>
          ) : (
            <p>No prize is set yet. When there is one, this page says what it is and how it is won. Agate never asks you to connect a wallet, sign anything or pay to play.</p>
          )}
        </div>
      </div>

      {round && round.winners.length > 0 && (
        <div className={styles.winners}>
          <h3>Last winners</h3>
          <ol>
            {round.winners.map((w) => (
              <li key={w.number}>
                <span>Round {w.number}</span>
                <strong>{w.name}</strong>
                <span className="num">{count(w.points)} points</span>
                <span className="num">
                  {w.prize}, {w.paid ? "sent" : "being checked"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {game.key && answer?.open && <OwnEntry key={game.key} player={game.key} onChanged={() => setChanges((n) => n + 1)} />}
    </section>
  );
}

/** What a player can change: the name, where a prize would go, and whether the entry stays. */
function OwnEntry({ player, onChanged }: { player: string; onChanged: () => void }) {
  const game = useGame();
  const [entry, setEntry] = useState<PlayerResponse | null>(null);
  const [name, setName] = useState(game.name ?? "");
  const [payout, setPayout] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let current = true;
    changePlayer({ key: player }).then(
      (e) => current && setEntry(e),
      (err) => current && setSaid(messageOf(err)),
    );
    return () => {
      current = false;
    };
  }, [player]);

  async function change(what: { name?: string; payout?: string }, done: (e: PlayerResponse) => string) {
    setBusy(true);
    try {
      const e = await changePlayer({ key: player, ...what });
      setEntry(e);
      setSaid(done(e));
      return e;
    } catch (err) {
      setSaid(messageOf(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    const e = await change({ name }, (x) => `You play as ${x.name} now.`);
    if (!e) return;
    setName(e.name);
    saveGame({ name: e.name });
    onChanged();
  }

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (await change({ payout }, (x) => `Saved. A prize would go to your ${x.payout?.chain} address ${x.payout?.short}.`)) setPayout("");
  }

  async function remove() {
    try {
      await deletePlayer(player);
      clearGame();
      onChanged();
    } catch (err) {
      setSaid(messageOf(err));
    }
  }

  return (
    <section aria-labelledby="entry-title" className={styles.entry}>
      <h3 id="entry-title" className={styles.entryTitle}>
        Your entry
      </h3>
      <div className={styles.forms}>
        <form onSubmit={rename}>
          <label htmlFor="entry-name">Name</label>
          <div className={styles.field}>
            <input id="entry-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} />
            <button className="btn btn-quiet btn-small" disabled={busy || !name.trim() || name.trim() === game.name}>
              Change
            </button>
          </div>
          <p>Everyone sees it next to your points.</p>
        </form>
        <form onSubmit={pay}>
          <label htmlFor="entry-payout">Payout address, if you want one</label>
          <div className={styles.field}>
            <input id="entry-payout" value={payout} onChange={(e) => setPayout(e.target.value)} placeholder={entry?.payout ? `${entry.payout.chain}, ${entry.payout.short}` : "Bitcoin or Solana address"} autoComplete="off" autoCapitalize="off" spellCheck={false} />
            <button className="btn btn-quiet btn-small" disabled={busy || !payout.trim()}>
              Save
            </button>
          </div>
          <p>
            Only the people who run Agate see it, and it ties the address to your name for them. Use one you keep for this. You need none to play.
            {entry?.payout && (
              <>
                {" "}
                <button type="button" className="link" disabled={busy} onClick={() => void change({ payout: "" }, () => "Your payout address is removed.")}>
                  Remove it
                </button>
              </>
            )}
          </p>
        </form>
      </div>
      <div className={styles.foot}>
        <p ref={status} tabIndex={-1} role="status">
          {said || (
            <>
              Your entry belongs to this browser. If you clear its data, nobody can get the entry back. <Link href="/legal/privacy#game">What is kept</Link>
            </>
          )}
        </p>
        <span className={styles.delete}>
          <ConfirmButton label="Delete my entry" confirmLabel="Yes, delete it" cancelLabel="Keep it" after={status} onConfirm={() => void remove()} />
        </span>
      </div>
    </section>
  );
}
