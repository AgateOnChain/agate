"use client";

import Link from "@/components/Link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import {
  clearGame,
  clearLists,
  clearRecent,
  clearWatchlist,
  getGame,
  getRecent,
  getWatchlist,
  onStorage,
  setStorageAllowed,
  STORAGE_KEYS,
  STORAGE_LIMITS,
  storageAllowed,
  storageAvailable,
  storedKeys,
  type SavedGame,
  type SavedItem,
} from "@/lib/client/storage";
import { lookHref } from "@/lib/look";
import { shortAddress } from "@/lib/solana/format";
import styles from "./StoragePreferences.module.css";

/*
 * Shows what Agate keeps in this browser, straight from local storage, and lets
 * the visitor clear it. Nothing on this page is sent anywhere.
 */

interface State {
  available: boolean;
  allowed: boolean;
  recent: SavedItem[];
  watch: SavedItem[];
  game: SavedGame;
  keys: ReturnType<typeof storedKeys>;
}

const SERVER: State = { available: true, allowed: true, recent: [], watch: [], game: { best: {}, late: 0 }, keys: { recent: false, watchlist: false, consent: false, play: false } };
let cache: { raw: string; state: State } = { raw: "", state: SERVER };

function snapshot(): State {
  const state: State = { available: storageAvailable(), allowed: storageAllowed(), recent: getRecent(), watch: getWatchlist(), game: getGame(), keys: storedKeys() };
  const raw = JSON.stringify(state);
  if (raw !== cache.raw) cache = { raw, state };
  return cache.state;
}

const noop = () => () => {};

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function StoragePreferences() {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const state = useSyncExternalStore(onStorage, snapshot, () => SERVER);
  const [said, setSaid] = useState("");
  const status = useRef<HTMLParagraphElement>(null);

  if (!ready) return <div className={styles.wait} aria-hidden="true" />;

  if (!state.available) {
    return (
      <div className={styles.blocked}>
        <p className="t-product">This browser does not let Agate store anything.</p>
        <p className="t-lead">Nothing is kept, so there is nothing to clear. Recent searches and the watchlist do not work until storage is allowed for this site.</p>
      </div>
    );
  }

  const { allowed, recent, watch, game, keys } = state;
  const songs = Object.keys(game.best).length;
  const nothing = !keys.recent && !keys.watchlist;

  const done = (message: string) => setSaid(message);

  return (
    <>
      <ul className={styles.rows}>
        <li>
          <div className={styles.what}>
            <h3>Recent searches</h3>
            <p className={`exact ${styles.key}`}>{STORAGE_KEYS.recent}</p>
            <p className={styles.about}>
              The last {STORAGE_LIMITS.recent} addresses or transactions you opened from the search field. Each entry holds the address or signature, its kind, a name if Agate knows one, and the time you opened it.
            </p>
          </div>
          <div className={styles.now}>
            <button
              type="button"
              role="switch"
              aria-checked={allowed}
              className={styles.switch}
              onClick={() => {
                setStorageAllowed(!allowed);
                done(allowed ? "Recent searches are no longer remembered. The list is cleared." : "Recent searches are remembered again.");
              }}
            >
              <span className={styles.track} aria-hidden="true">
                <span className={styles.knob} />
              </span>
              <span>Remember recent searches</span>
              <span className={styles.state} aria-hidden="true">
                {allowed ? "On" : "Off"}
              </span>
            </button>
            {allowed ? (
              recent.length ? (
                <ul className={styles.items}>
                  {recent.map((r) => (
                    <li key={r.id}>
                      <Link href={lookHref(r.id, r.kind)}>
                        {r.label ? <span>{r.label}</span> : null}
                        <span className="exact">{shortAddress(r.id, 6, 6)}</span>
                      </Link>
                      <small>{r.kind === "signature" ? "Transaction" : "Address"}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.none}>Nothing stored. Switching this off also clears the list.</p>
              )
            ) : (
              <p className={styles.none}>Nothing stored, and nothing will be while this is off.</p>
            )}
          </div>
          <p className={styles.acts}>
            <button
              type="button"
              className="btn btn-line btn-small"
              disabled={!recent.length}
              onClick={() => {
                clearRecent();
                done("Recent searches cleared.");
                // The button is now unavailable. The message takes the focus so that Tab continues from here.
                status.current?.focus();
              }}
            >
              Clear recent searches
            </button>
          </p>
        </li>

        <li>
          <div className={styles.what}>
            <h3>Watchlist</h3>
            <p className={`exact ${styles.key}`}>{STORAGE_KEYS.watchlist}</p>
            <p className={styles.about}>Up to {STORAGE_LIMITS.watchlist} addresses you chose to watch, each with the same four fields.</p>
          </div>
          <div className={styles.now}>
            {watch.length ? (
              <p>
                <span className="num">{count(watch.length, "address", "addresses")}</span> stored. <Link href="/watchlist">Open the watchlist</Link>
              </p>
            ) : (
              <p className={styles.none}>Nothing stored.</p>
            )}
          </div>
          <p className={styles.acts}>
            <ConfirmButton
              label="Clear watchlist"
              confirmLabel={`Yes, clear ${count(watch.length, "address", "addresses")}`}
              disabled={!watch.length}
              after={status}
              onConfirm={() => {
                clearWatchlist();
                done("Watchlist cleared.");
              }}
            />
          </p>
        </li>

        <li>
          <div className={styles.what}>
            <h3>The game</h3>
            <p className={`exact ${styles.key}`}>{STORAGE_KEYS.play}</p>
            <p className={styles.about}>
              Written once you finish a song. It holds your best runs and how late your speaker is. If you entered the ranking, it also holds your player name and the key that lets this browser change your entry.
            </p>
          </div>
          <div className={styles.now}>
            {keys.play ? (
              <p>
                <span className="num">{count(songs, "best run", "best runs")}</span> stored{game.name ? `, and the key to the entry of ${game.name}` : ""}.
                {game.name && (
                  <>
                    {" "}
                    Clearing this does not take the entry out of the ranking, and without the key nobody can change it. <Link href="/play#ranking-title">Delete the entry first</Link>
                  </>
                )}
              </p>
            ) : (
              <p className={styles.none}>Nothing stored.</p>
            )}
          </div>
          <p className={styles.acts}>
            <ConfirmButton
              label="Clear the game"
              confirmLabel="Yes, clear the game"
              cancelLabel="Keep it"
              disabled={!keys.play}
              after={status}
              onConfirm={() => {
                clearGame();
                done("What the game stored is cleared.");
              }}
            />
          </p>
        </li>

        <li>
          <div className={styles.what}>
            <h3>Your choice</h3>
            <p className={`exact ${styles.key}`}>{STORAGE_KEYS.consent}</p>
            <p className={styles.about}>Written only while remembering recent searches is switched off, so that Agate knows not to start again.</p>
          </div>
          <div className={styles.now}>{keys.consent ? <p>Stored: remembering recent searches is off.</p> : <p className={styles.none}>Nothing stored. Remembering is on, which needs no entry.</p>}</div>
          <p className={styles.acts} />
        </li>
      </ul>

      <div className={styles.foot}>
        <p ref={status} tabIndex={-1} className={styles.said} role="status" aria-live="polite">
          {said}
        </p>
        <p className={styles.all}>
          <ConfirmButton
            label="Clear both lists"
            confirmLabel="Yes, clear both lists"
            disabled={nothing}
            after={status}
            onConfirm={() => {
              clearLists();
              done(allowed && !keys.play ? "Both lists cleared. Agate now stores nothing in this browser." : "Both lists cleared.");
            }}
          />
        </p>
      </div>
    </>
  );
}
