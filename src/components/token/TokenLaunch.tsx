"use client";

import Link from "next/link";
import { formatCompact, shareText, utcStamp } from "@/lib/solana/format";
import ex from "../roots/RootsExplorer.module.css";
import type { TokenSelection } from "./TokenCanvas";
import type { LaunchState } from "./useLaunch";
import { titleOf, type TokenView } from "./view";
import styles from "./TokenNetwork.module.css";

/** Where the side panel scrolls to when the overview's figures are followed to their list. */
export const LAUNCH_SECTION_ID = "token-launch";

const big = (v: string) => BigInt(v);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why a creation block is not shown, in the words of what was tried. */
function whyNot(state: LaunchState): string | null {
  const { launch } = state;
  if (!launch || launch.status === "found") return null;
  if (launch.status === "no-curve") return "Agate reads the creation block of tokens launched on pump.fun. This mint has no bonding-curve account there.";
  if (launch.status === "too-much-history")
    return `The bonding-curve account of this token has more history than Agate reads in one go. ${launch.signaturesRead.toLocaleString("en-US")} of its transactions were read and the creation block was not reached.`;
  return "The oldest block of this token's bonding-curve account does not mint the token, so its creation block could not be established.";
}

/** The two figures of a creation block: what was bought in it, and what its buyers hold now. */
function Figures({ state }: { state: LaunchState }) {
  const { launch } = state;
  const block = launch?.block;
  if (!launch || !block) return null;
  const bought = shareText(big(block.bought), big(block.minted));
  const held = launch.heldTotal === null ? null : shareText(big(launch.heldTotal), big(launch.supply));
  return (
    <dl className={styles.launchFigures}>
      <div>
        <dt>Bought in this block</dt>
        <dd className="num">{bought ?? "n/a"}</dd>
        <dd className={styles.launchNote}>
          of the minted supply, by {count(block.buyers.length, "address", "addresses")}
        </dd>
      </div>
      <div>
        <dt>Held by them now</dt>
        <dd className="num">{held ?? "Not read"}</dd>
        <dd className={styles.launchNote}>
          {held === null
            ? "their balances could not be read"
            : launch.heldRead < block.buyers.length
              ? `of today's supply, read for ${launch.heldRead} of ${block.buyers.length}`
              : "of today's supply"}
        </dd>
      </div>
    </dl>
  );
}

/** The short form for the overview: the two figures and the way to the list. */
export function LaunchSummary({ state, onOpen }: { state: LaunchState; onOpen: () => void }) {
  const { launch, error, reading } = state;
  const reason = whyNot(state);
  if (!launch && !error && !reading) return null;
  return (
    <div className={ex.block}>
      <h3>Creation block</h3>
      {reading && (
        <p className="t-label" role="status">
          Reading the block this token was created in.
        </p>
      )}
      {error && (
        <>
          <p className={ex.errorText}>{error}</p>
          <button type="button" className="btn btn-line btn-small" onClick={state.retry}>
            Try again
          </button>
        </>
      )}
      {reason && <p className="t-label">{reason}</p>}
      {launch?.block && (
        <>
          <Figures state={state} />
          <button type="button" className={ex.textButton} onClick={onOpen}>
            See who bought in it
          </button>
        </>
      )}
    </div>
  );
}

/** The long form, under "Who holds": the block, its buyers one by one, and how it was read. */
export function LaunchSection({ state, view, onSelect }: { state: LaunchState; view: TokenView; onSelect: (s: TokenSelection | null) => void }) {
  const { launch, error, reading } = state;
  const reason = whyNot(state);
  const block = launch?.block;
  if (!launch && !error && !reading) return null;
  return (
    <div className={ex.block} id={LAUNCH_SECTION_ID}>
      <h3>Creation block</h3>
      {reading && (
        <p className="t-label" role="status">
          Reading the block this token was created in.
        </p>
      )}
      {error && (
        <>
          <p className={ex.errorText}>{error}</p>
          <button type="button" className="btn btn-line btn-small" onClick={state.retry}>
            Try again
          </button>
        </>
      )}
      {reason && <p className="t-label">{reason}</p>}
      {launch && block && (
        <>
          <Figures state={state} />
          <p className="t-support">
            {view.symbol} was created on <span className="num">{utcStamp(block.blockTime)}</span> in{" "}
            <Link className="link" href={`/tx/${block.creation}`}>
              this transaction
            </Link>
            {block.signers.length > 0 && (
              <>
                , signed by{" "}
                <Link className="link exact" href={`/roots/${block.signers[0]}`}>
                  {titleOf(block.signers[0], view)}
                </Link>
              </>
            )}
            . {count(block.txs, "transaction", "transactions")} of that block named the token&apos;s bonding-curve account
            {block.failed > 0 ? `, ${block.failed} of them failed` : ""}.
          </p>
          {block.buyers.length === 0 ? (
            <p className="t-label">Nobody was left with {view.symbol} by the end of that block.</p>
          ) : (
            <ol className={styles.launchList}>
              {block.buyers.map((b) => {
                const held = launch.held[b.address];
                const inner = (
                  <>
                    <span className={styles.who}>
                      <span>{titleOf(b.address, view)}</span>
                      <small>{b.signedCreation ? "Signed the creation" : "Bought in the same block"}</small>
                    </span>
                    <span className={styles.launchAmounts}>
                      <span className="num">
                        {formatCompact(big(b.bought), launch.decimals)} <small>{shareText(big(b.bought), big(block.minted))}</small>
                      </span>
                      <small className="num">{held === undefined ? "Balance not read" : big(held) === BigInt(0) ? "Holds none now" : `Holds ${formatCompact(big(held), launch.decimals)} now`}</small>
                    </span>
                  </>
                );
                return (
                  <li key={b.address}>
                    {view.net.nodes.has(b.address) ? (
                      <button type="button" onClick={() => onSelect({ type: "node", id: b.address })}>
                        {inner}
                      </button>
                    ) : (
                      <Link href={`/roots/${b.address}`} title="Not drawn in the picture. Opens this address.">
                        {inner}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {launch.capped && <p className="t-label">That block held more transactions than Agate reads. The list can be incomplete.</p>}
          <ul className={ex.notes}>
            <li>
              pump.fun mints a new token into a bonding-curve account derived from the mint. Agate reads the oldest block of that account and adds up, per address, what the block left it with.
            </li>
            <li>
              Buying in the block of the creation takes preparation, such as transactions sent together with it. Launch tools call this share the bundle. It does not show who controls an address, and the
              buyers are not connected to each other by it.
            </li>
            <li>What an address holds now is read from the token account it bought into. It may have passed tokens on to other addresses, which this does not follow.</li>
          </ul>
        </>
      )}
    </div>
  );
}
