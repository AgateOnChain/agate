"use client";

import Link from "@/components/Link";
import { CHECK_LEAST, FRESH_DAYS, type HolderCheck as Check, type SignId } from "@/lib/token/check";
import { shareText } from "@/lib/solana/format";
import type { MintInfo } from "@/lib/solana/types";
import type { HolderCheckState } from "./useHolderCheck";
import type { LaunchState } from "./useLaunch";
import { titleOf, type TokenView } from "./view";
import styles from "./HolderCheck.module.css";

/** A sign as the check lists it, and as one word beside a wallet. */
const LISTED: Record<SignId, string> = {
  creator: "Creator or creator-funded",
  bundle: "Bought in the creation block",
  linked: "Same first funder as another",
  bot: "Trades like a bot",
  fresh: `New in the last ${FRESH_DAYS} days`,
};
export const SIGN_WORD: Record<SignId, string> = { creator: "Creator", bundle: "Bundle", linked: "Shared funder", bot: "Bot", fresh: "New wallet" };

interface Props {
  state: HolderCheckState;
  launch: LaunchState;
  mint: MintInfo | undefined;
  view: TokenView;
  /** Why the largest owners are not known. */
  failed: string | null;
  /** Shows the wallets one by one. */
  onOpen: () => void;
}

/** The signs that need the block a token was created in. */
const FROM_CREATION = new Set<SignId>(["creator", "bundle"]);

/** What the figure says, as a sentence. Null while it is being worked out. */
function sentence({ check, reading, wallets }: HolderCheckState, symbol: string): string {
  if (!check) return `Reading who holds the most ${symbol}.`;
  if (reading) return `of the largest wallets looked at so far.`;
  if (wallets.length < CHECK_LEAST) return `Too few wallets hold ${symbol} to say something about them.`;
  if (check.clean === null) return "The largest wallets could not be read just now.";
  return `Of what these ${check.wallets.length} large wallets hold, ${check.clean}% sits with wallets that show none of these signs.`;
}

/** One in twenty: from here on a single wallet is worth a mention. */
const LARGE_PART = BigInt(20);

/** What says something about a token and is not a matter of who a wallet is, so it stays out of the percentage. */
function besides({ wallets }: HolderCheckState, launch: LaunchState, mint: MintInfo | undefined): string {
  const block = launch.launch?.block;
  const bought = block && BigInt(block.bought) > BigInt(0) ? shareText(BigInt(block.bought), BigInt(block.minted)) : null;
  const powers = mint && [mint.mintAuthority && "create new tokens", mint.freezeAuthority && "freeze accounts"].filter(Boolean).join(" and ");
  const alone = mint ? wallets.filter((w) => w.amount * LARGE_PART >= BigInt(mint.supply) && w.amount > BigInt(0)).length : 0;
  return [alone > 0 && `${alone} ${alone === 1 ? "wallet holds" : "wallets hold"} 5% of the supply or more${alone === 1 ? "" : " each"}.`, bought && `${bought} of the supply was bought in the block the token was created in.`, mint && (powers ? `Someone can still ${powers}.` : "Nobody can create new tokens or freeze accounts.")].filter(Boolean).join(" ");
}

/**
 * One percentage for a token's largest wallets, and everything it is made of: the wallets as a strip, each as
 * wide as what it holds, and the signs that were looked for. It is a sum the reader can add up, not advice.
 */
export function HolderCheck({ state, launch, mint, view, failed, onOpen }: Props) {
  const { check, wallets, reading } = state;
  const also = besides(state, launch, mint);
  const done = check !== null && !reading && check.clean !== null;
  return (
    <section className={`page ${styles.section}`} aria-labelledby="holder-check">
      <div className={styles.tile}>
        <div className={styles.result} role="status">
          <h2 id="holder-check">Holder check</h2>
          <p className={styles.figure}>
            {done ? (
              <>
                <span className="num">{check.clean}%</span> <small>clean</small>
              </>
            ) : (
              <span className={`num ${styles.open}`}>{reading && check ? `${check.wallets.length}/${wallets.length}` : failed || check ? "n/a" : "0"}</span>
            )}
          </p>
          <p className="t-support">{failed && !check ? "The largest wallets could not be read just now." : sentence(state, view.symbol)}</p>
        </div>
        <div className={styles.reasons}>
          <Strip check={check} wallets={wallets} view={view} />
          <dl className={styles.signs}>
            {(check?.signs ?? EMPTY).map(({ id, amount, wallets: n }) => {
              const unknown = FROM_CREATION.has(id) && !check?.creation;
              return (
                <div key={id} data-shows={n > 0 || undefined}>
                  <dt>{LISTED[id]}</dt>
                  <dd className="num">
                    {n > 0 ? (
                      <>
                        {n} {n === 1 ? "wallet" : "wallets"} <span>{shareText(amount, check!.held)}</span>
                      </>
                    ) : unknown && (launch.launch || launch.error) ? (
                      "Not known"
                    ) : reading || !check || unknown ? (
                      "…"
                    ) : (
                      "None"
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {also && <p className={styles.also}>Not part of the percentage: {also}</p>}
        </div>
        <div className={styles.foot}>
          <p className="t-label">
            {done && (
              <>
                Checked: {shareText(check.held, view.supply)} of the supply
                {check.unread > 0 && `, ${check.unread} of ${wallets.length} wallets not read`}.{" "}
              </>
            )}
            A sign is not proof of bad intent, and none is no promise. This is not advice to buy or sell. <Link href="/docs/methodology#holder-check">How it is counted</Link>
          </p>
          <div className={styles.actions}>
            {!reading && check !== null && check.unread > 0 && (
              <button type="button" className="btn btn-line btn-small" onClick={state.retry}>
                Try the rest again
              </button>
            )}
            {check && (
              <button type="button" className="btn btn-quiet btn-small" onClick={onOpen}>
                See these wallets
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const EMPTY: Check["signs"] = (Object.keys(LISTED) as SignId[]).map((id) => ({ id, amount: BigInt(0), wallets: 0 }));

/** The checked wallets side by side, the largest first, each as wide as what it holds. */
function Strip({ check, wallets, view }: { check: Check | null; wallets: HolderCheckState["wallets"]; view: TokenView }) {
  const signs = new Map(check?.wallets.map((w) => [w.address, w.signs]));
  const largest = wallets[0]?.amount || BigInt(1);
  const marked = check?.wallets.filter((w) => w.signs.length > 0).length ?? 0;
  return (
    <div className={styles.strip} role="img" aria-label={`The largest wallets, each as wide as what it holds. ${marked} of ${check?.wallets.length ?? 0} checked wallets show a sign.`}>
      {wallets.map((w) => {
        const found = signs.get(w.address);
        const says = !found ? "Not read" : found.length === 0 ? "No sign" : found.map((s) => SIGN_WORD[s]).join(", ");
        return (
          <span
            key={w.address}
            data-is={!found ? undefined : found.length > 0 ? "marked" : "clean"}
            style={{ flexGrow: Math.max(1, Number((w.amount * BigInt(1000)) / largest)) }}
            title={`${titleOf(w.address, view)}, ${shareText(w.amount, view.supply) ?? "n/a"} of the supply. ${says}`}
          />
        );
      })}
    </div>
  );
}
