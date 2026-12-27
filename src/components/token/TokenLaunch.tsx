"use client";

import Link from "@/components/Link";
import { rootsHref, txHref } from "@/lib/look";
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
  return "The creation block of this token could not be found.";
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
  // A token that was not launched on a curve Agate knows has no such block to read, so there is nothing to show.
  if (launch?.status === "no-curve") return null;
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

/** The long form, under "Who holds": the block, and its buyers one by one. */
export function LaunchSection({ state, view, onSelect }: { state: LaunchState; view: TokenView; onSelect: (s: TokenSelection | null) => void }) {
  const { launch, error, reading } = state;
  const reason = whyNot(state);
  const block = launch?.block;
  if (!launch && !error && !reading) return null;
  // A token that was not launched on a curve Agate knows has no such block to read, so there is nothing to show.
  if (launch?.status === "no-curve") return null;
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
            {view.symbol} was launched on {launch.venue} on <span className="num">{utcStamp(block.blockTime)}</span> in{" "}
            <Link className="link" href={txHref(block.creation)}>
              this transaction
            </Link>
            {block.signers.length > 0 && (
              <>
                , signed by{" "}
                <Link className="link exact" href={rootsHref(block.signers[0])}>
                  {titleOf(block.signers[0], view)}
                </Link>
              </>
            )}
            .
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
                      <Link href={rootsHref(b.address)} title="Not drawn in the picture. Opens this address.">
                        {inner}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {launch.capped && <p className="t-label">This list can be incomplete.</p>}
          <p className="t-label">
            Launch tools call this share the bundle. Buying in the same block does not show who controls an address, and it does not connect the buyers to each other.
          </p>
        </>
      )}
    </div>
  );
}
