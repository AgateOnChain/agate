import type { Metadata } from "next";
import Link from "next/link";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { MAX_TRACE_STEPS } from "@/lib/roots/funding";
import { HISTORY_PAGE } from "@/lib/solana/origin";
import { CHECK_LEAST, CHECK_WALLETS, FRESH_DAYS } from "@/lib/token/check";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How a Solana transaction becomes a line on the screen, which rules keep the numbers honest and where Agate stops.",
};

const CONTENTS: [string, string][] = [
  ["reads", "What Agate reads"],
  ["movements", "From a transaction to movements"],
  ["kinds", "Kinds of address"],
  ["line", "What a line means"],
  ["names", "Where names come from"],
  ["categories", "Transaction categories"],
  ["alike", "Look-alike addresses"],
  ["rules", "Token rules"],
  ["holders", "Largest accounts"],
  ["holder-check", "Holder check"],
  ["pressure-test", "Pressure test"],
  ["token-network", "A token as a network"],
  ["creation", "Creation block"],
  ["funding", "First funding"],
  ["treasury", "Treasury reading"],
  ["never", "What Agate does not conclude"],
];

const CATEGORIES: [string, string][] = [
  ["Burn", "The transaction contains a burn instruction."],
  ["Lock program", "It calls a lock or vesting program Agate knows."],
  ["Swap", "It calls an exchange program, and a signer ended with less of one asset and more of another."],
  ["Exchange program", "It calls an exchange program without such a change for a signer: adding or removing liquidity, claiming fees. The record alone does not say more."],
  ["Mint", "It contains a mint instruction."],
  ["Staking", "It calls the stake or vote program."],
  ["Transfer", "It only uses the basic programs and moves an asset from one owner to another."],
  ["Account setup", "It only uses the basic programs and moves nothing between owners, such as creating a token account."],
  ["Program call", "Anything else."],
];

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Methodology</h1>
        <p className="t-lead">How a Solana transaction becomes a line on the screen, which rules keep the numbers honest and where Agate stops.</p>
      </header>

      <nav aria-label="On this page">
        <ol className={reading.contents}>
          {CONTENTS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className={`${sheet.prose} ${reading.text}`}>
        <h2 id="reads">What Agate reads</h2>
        <p>
          Agate reads Solana mainnet at the finalized level: transactions, balances and token data. Finalized means the network can no longer undo the block. Everything it reads is public and can be checked on any explorer
          with the address or the signature.
        </p>
        <p>Agate never asks you to connect a wallet, sign a message or send a transfer. It holds no keys and cannot move anything.</p>

        <h2 id="movements">From a transaction to movements</h2>
        <p>
          A transaction is a list of instructions, plus the balance of every account before and after. Agate turns that into movements: an amount of one asset going from one owner to another. Six rules decide what counts.
        </p>
        <dl>
          <dt>Every instruction is counted once</dt>
          <dd>A transfer, burn or mint counts whether it sits at the top level or inside another program&apos;s call. Those are different instructions, so nothing is counted twice.</dd>
          <dt>Token accounts are resolved to their owner</dt>
          <dd>
            A token sits in a token account that belongs to a wallet or to an account a program holds. Agate shows the owner. A movement between two accounts of the same owner, such as wrapping SOL or paying rent for your own
            token account, is internal and left out.
          </dd>
          <dt>SOL that moved without a transfer instruction is marked</dt>
          <dd>
            A program can take SOL out of an account it controls without a transfer instruction. Agate finds this as the part of a balance change that the instructions do not explain and shows it as settled by a program,
            derived from the balances. It names the other side only when a single party stands there. With several parties on both sides the record does not say who paid whom, and Agate does not guess.
          </dd>
          <dt>The fee payer is not the owner</dt>
          <dd>Who paid the network fee is recorded separately. Paying the fee does not make an account the sender or the owner of anything in the transaction.</dd>
          <dt>A failed transaction moved nothing</dt>
          <dd>It cost its fee and nothing else. It is listed as failed and never counted in a total.</dd>
          <dt>Amounts are whole numbers</dt>
          <dd>
            Agate calculates in the smallest unit of each asset, lamports for SOL, with integers and never with floating point. Large figures on the network are shortened for display. Lists and transaction pages show the
            exact amount.
          </dd>
        </dl>
        <p>
          Every movement carries its basis: an instruction, or a balance change. The transaction page shows the basis next to each row, together with the balances before and after, so a figure can be traced to the record it
          comes from.
        </p>

        <h2 id="kinds">Kinds of address</h2>
        <p>The kind of an address is read from its account, not guessed from its behaviour.</p>
        <dl>
          <dt>Wallet</dt>
          <dd>An account owned by the System Program whose address a key can sign for.</dd>
          <dt>Program-derived address</dt>
          <dd>An address no key exists for. Only the program it was derived by can move what it holds. Pools, vaults and escrows are usually of this kind.</dd>
          <dt>Program-owned account</dt>
          <dd>An account that belongs to a program other than the System Program and stores that program&apos;s data.</dd>
          <dt>Token account and token mint</dt>
          <dd>A token account holds one token for one owner. A mint defines a token: its supply, its decimals and who may change it.</dd>
          <dt>Program</dt>
          <dd>Executable code.</dd>
        </dl>
        <p>An account held by a program usually holds assets for many people. Agate marks such accounts, because a large balance there is not one holder&apos;s balance.</p>

        <h2 id="line">What a line means</h2>
        <p>
          <strong>A line means that at least one finalized transfer was observed between two owners in the history loaded so far.</strong> Sources are drawn on the left, destinations on the right. A thicker line carried more
          transfers, or a larger amount when one asset is selected. A green line brought value to the address that was opened, a red one took value away from it. The beads on a line travel in the direction the value went.
        </p>
        <p>A line does not show who controls an address. Two connected addresses are not evidence of common ownership: exchanges, apps, bots and strangers send to wallets they have nothing to do with.</p>
        <p>
          Histories are read newest first, one page at a time. The page header says how many transactions are loaded and which period they cover, and every total refers to that period. On each side of an opened address the
          network draws the counterparties with the most transfers, up to 12 on a wide screen, and folds the rest into one group. The list view shows all of them.
        </p>

        <h2 id="names">Where names come from</h2>
        <p>An address is shown with a name only when the name has a source, and the source is shown with it.</p>
        <dl>
          <dt>Programs and well-known mints</dt>
          <dd>
            A short list kept in Agate&apos;s code, each entry with the documentation it was taken from. <Link href="/docs/data-sources#labels">The whole list is on the data sources page.</Link>
          </dd>
          <dt>Agate&apos;s own wallets</dt>
          <dd>Once its token exists, the wallets Agate publishes for it appear with the role it states. Agate names no wallet of anyone else.</dd>
          <dt>Accounts a program derives for a wallet</dt>
          <dd>
            Some programs derive an account from a wallet&apos;s address, for example a creator vault. Anyone can repeat the calculation, so a match is a fact about the address. It says which program controls the account
            and which wallet it was derived for, not who holds that wallet&apos;s key.
          </dd>
          <dt>Accounts a program shares</dt>
          <dd>Some programs hold the tokens of all their pools, or pay all their creators, from one address. Agate names those it has repeated the derivation of, such as the pools of Raydium or the collector of bond.rip.</dd>
          <dt>A token&apos;s own name</dt>
          <dd>The name and symbol a token stores about itself. Anyone can give a token any name, so Agate marks it as self-given. The mint address is what identifies a token.</dd>
        </dl>
        <p>Agate does not attach names of people or companies to addresses on its own, and it does not take labels from user reports.</p>

        <h2 id="categories">Transaction categories</h2>
        <p>Each transaction gets one label. The first line of this table that applies wins.</p>
        <div className={sheet.table} role="region" aria-label="Transaction categories" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Label</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORIES.map(([label, when]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>The basic programs are the System, Token, Token-2022, Associated Token, Compute Budget, Memo and Address Lookup Table programs. A label describes what the record contains. It is not a judgement of intent.</p>

        <h2 id="alike">Look-alike addresses</h2>
        <p>
          Most screens shorten an address to its first and last characters. Someone can create an address that matches another one at both ends and send a tiny transfer from it, hoping it gets copied from a history by
          mistake. When two addresses in the loaded data share both ends, Agate shows more characters of each and says so. That is a statement about characters. It is not a claim about who created either address.
        </p>

        <h2 id="rules">Token rules</h2>
        <p>
          For a token, Agate reads the mint account and lists what it allows: creating new tokens, freezing accounts, moving tokens without the holder, charging a transfer fee, running an extra program on every transfer,
          changing the name, and the other Token-2022 extensions it understands. Each rule names the address that holds the power.
        </p>
        <p>
          <strong>Agate does not say whether a power is a problem.</strong> That depends on the token. A regulated stablecoin keeps the power to freeze on purpose, while the same power on an anonymous token deserves a second
          look. Extensions Agate does not understand are listed by name and left without comment.
        </p>

        <h2 id="holders">Largest accounts</h2>
        <p>
          Agate reads the largest token accounts of a mint: up to 40 of them, or the 20 a node lists itself when a keyed provider is set. It merges accounts of the same owner, shows each owner&apos;s share of the total supply and marks owners that are held by a program. The shares of the
          largest 1, 5 and 10 owners are sums of those rows.
        </p>
        <p>
          The list is a floor, not a census: an owner who spreads tokens over many small accounts does not appear, and two owners can be the same person. Without a keyed provider Agate goes through every account of the token to find
          the largest. For a widely held token that takes up to a minute.
        </p>

        <h2 id="holder-check">Holder check</h2>
        <p>
          The percentage at the top of a token is a sum. Agate takes the {CHECK_WALLETS} largest wallets among the largest accounts, leaves out pools and other accounts a program controls, and looks at each wallet for
          five signs. What the wallets without a sign hold, divided by what all of them hold, is the percentage. It is cut, not rounded, and nothing is weighted, so you can add it up again.
        </p>
        <ul>
          <li>
            <strong>Creator or creator-funded.</strong> The wallet signed the creation of the token, or its first SOL came from a wallet that did.
          </li>
          <li>
            <strong>Bought in the creation block.</strong> Explained under <a href="#creation">Creation block</a>. Launch tools call it the bundle.
          </li>
          <li>
            <strong>Same first funder as another.</strong> Two of the wallets got their first SOL from the same address, or one of them from the other. An address with {HISTORY_PAGE.toLocaleString("en-US")} transactions
            or more, such as an exchange, pays for strangers and links nobody.
          </li>
          <li>
            <strong>Trades like a bot.</strong> The wallet&apos;s newest {HISTORY_PAGE.toLocaleString("en-US")} transactions fit into one day, and the latest one is a trade it signed itself.
          </li>
          <li>
            <strong>New in the last {FRESH_DAYS} days.</strong> The wallet&apos;s first transaction is younger than that, or it has none.
          </li>
        </ul>
        <p>
          A wallet with several signs counts once. For a wallet with {HISTORY_PAGE.toLocaleString("en-US")} transactions or more, Agate does not look for the beginning, so it can miss who paid for it. Wallets that could
          not be read are left out of the sum and named beside it, and with fewer than {CHECK_LEAST} wallets there is no percentage. The first two signs need the creation block, which Agate can read for tokens from
          pump.fun, Raydium LaunchLab and bond.rip. What a single wallet holds, what was bought at the launch and what the mint allows stand beside the percentage and are not part of it.
        </p>
        <p>
          <strong>The percentage is not a chance of profit and not advice to buy or sell.</strong> A wallet with a sign can be harmless, a careful insider shows none, and a price can fall with every wallet clean.
        </p>

        <h2 id="pressure-test">Pressure test</h2>
        <p>
          The test answers one question: if these wallets sold everything now, what would the token&apos;s pools pay, and what would be left of the price? It offers the same large wallets as the holder check, and you choose who
          sells.
        </p>
        <p>
          The simplest pool has two sides: the token, and what it is paid in, such as SOL. The two sides multiplied with each other stay the same in every trade. So a sale of <em>a</em> tokens into a pool with <em>T</em> tokens and{" "}
          <em>S</em> SOL pays <em>S × a ÷ (T + a)</em>, and of the price <em>(T ÷ (T + a))²</em> is left. In which order the wallets sell makes no difference to what they get together.
        </p>
        <p>
          Other pools spread their liquidity over steps of the price. Between two steps the same rule holds, with another amount of liquidity. So Agate reads the steps below today&apos;s price and walks down them until everything is
          sold. Where no step follows, nobody buys any more, and the pool is empty.
        </p>
        <ul>
          <li>Agate reads the launch curves of pump.fun, Raydium LaunchLab and Meteora, and the pools of PumpSwap, Raydium AMM v4, Raydium CPMM, Raydium Concentrated Liquidity, Orca Whirlpools, Meteora DAMM v2 and Meteora DLMM.</li>
          <li>It asks each of these exchanges for every pool that names the token, and reads the eight with the most money inside. What the others hold together is named below the result. A token with more than about 5,000 pools, and the ones other tokens are paid in, such as SOL and USDC, get no result.</li>
          <li>If more of the token lies in pools Agate cannot calculate with, or most of the money in pools it did not read, there is no result instead of a wrong one.</li>
          <li>Several pools are calculated together. The sale is split so that all of them end at the same price, which is the split that pays the most. Today&apos;s price is that of the pool that can pay out the most.</li>
          <li>Pools in USDC and in SOL are counted in one unit, at the price of Orca&apos;s pool for the two. Pools that pay in anything else are left out next to them.</li>
          <li>Some PumpSwap pools count with more SOL than they hold. The test does the same, and never pays out more than is there.</li>
          <li>Open limit orders are not counted, and fees are left out. Fees make a real sale pay slightly less.</li>
          <li>The amount you type for yourself is calculated in your browser and sent nowhere.</li>
        </ul>
        <p>
          <strong>It is a sum about this moment. It does not say that anyone will sell.</strong> Buyers can step in between two sales, and every trade changes the pools. Agate reads them again every 30 seconds while the page is in
          front.
        </p>

        <h2 id="token-network">A token as a network</h2>
        <p>
          A mint opens as a picture with the token in the middle. It is built from the finalized transactions that name the mint, newest first, as far as they were loaded. Every address that sent or received the token in
          them becomes a mark, every pair that exchanged it a line.
        </p>
        <ul>
          <li>Accounts only a program can move, such as pools, stand on the band nearest to the token. Owners of the largest accounts stand on the next, everyone else on the outer one.</li>
          <li>
            A buyer is an address whose own swap left it with more of the token, a seller one it left with less. A purchase that a relayer signed for someone else is counted for neither, because the record does not
            say whose decision it was. The lines of a purchase are green, those of a sale red, and transfers that were no trade are pale.
          </li>
          <li>What an address holds now is read from the token accounts that appear in the loaded transfers. It can hold more in an account that did not appear there. A closed account counts as empty.</li>
          <li>The picture has room for a limited number of addresses. The ones that moved the least are left out. Failed transactions move nothing and are not counted.</li>
        </ul>
        <p>
          <strong>Two addresses that traded with the same pool are not connected to each other by that.</strong> Their lines meet at the pool because that is where the token came from.
        </p>

        <h2 id="creation">Creation block</h2>
        <p>
          A launchpad mints the whole supply into a bonding curve, and every early purchase is a transfer out of it. pump.fun and Raydium LaunchLab derive the address of the curve&apos;s account from the mint. bond.rip
          launches through a curve at Raydium or Meteora and keeps an account for each launch that names it. Agate reads the list of the curve&apos;s transactions to its oldest block, finds the transaction that minted the supply, and adds up, per address, what the transactions of that block left it with.
        </p>
        <ul>
          <li>The share bought is measured against the supply minted in the creation. The share held now is measured against today&apos;s supply, from the token accounts the buyers bought into.</li>
          <li>An address that bought and sold again within the block counts with what it kept. Failed transactions are counted and move nothing.</li>
          <li>A pool that was filled in the same block is not a buyer and is left out.</li>
          <li>A token that was launched in another way has no account Agate can look up from its mint, so the panel leaves this part out. A curve with more history than Agate reads in one go is reported as not found.</li>
        </ul>
        <p>
          <strong>Buying in the block of the creation takes preparation, which is why launch tools call this share the bundle. It does not show who controls an address.</strong> The buyers are not connected to each other
          by it, and an address that holds nothing now may have passed its tokens on, which this reading does not follow.
        </p>

        <h2 id="funding">First funding</h2>
        <p>
          Every wallet needs SOL before it can do anything. On request, Agate reads the oldest transactions of a wallet, finds the first one in which SOL arrived in the wallet itself, and names the sender. It then repeats that
          for the sender, {MAX_TRACE_STEPS} steps at most.
        </p>
        <ul>
          <li>Rent that someone pays into a token account of the wallet does not count. A stranger who sends a token pays that, and the wallet cannot spend it.</li>
          <li>When several addresses sent SOL in that first transaction, all are listed and the largest is followed.</li>
          <li>The trace ends at an account held by a program, at an address with more history than Agate reads for one step, and when it would walk in a circle. It says which.</li>
          <li>Lists of transactions are read only from providers that keep the whole ledger. A provider that has dropped old blocks would present a later transaction as the first.</li>
        </ul>
        <p>
          <strong>A first funding shows where an address got its first SOL. It does not show who controls either address.</strong> Exchanges, apps and other people fund wallets they do not own.
        </p>

        <h2 id="treasury">Treasury reading</h2>
        <p>
          For a project that has published its wallets, Agate adds up what those wallets did. The roles are the project&apos;s own statement. Agate does not decide whether a split is right: it shows what was stated next to
          what was observed.
        </p>
        <dl>
          <dt>Period</dt>
          <dd>Each wallet is known back to a different point. Only the stretch that every wallet&apos;s loaded history covers is counted, so that totals of two wallets can be set side by side.</dd>
          <dt>Claim</dt>
          <dd>A successful transaction in which the income wallet received SOL, native or wrapped, from an account a program controls, without handing over a token in the same transaction.</dd>
          <dt>Sent and stayed</dt>
          <dd>Sent is what the income wallet moved onward in that same transaction. Stayed is the claim minus everything sent. Network fees are not deducted.</dd>
          <dt>Burn</dt>
          <dd>A burn instruction on the project&apos;s token whose tokens belonged to one of the wallets that were read.</dd>
          <dt>Paid for a burn</dt>
          <dd>
            Derived: the SOL the wallet spent in the burn&apos;s transaction, in proportion to how much of what it bought there was burned. A wallet can buy more than it burns in one transaction, so the whole spend would
            overstate the burn.
          </dd>
        </dl>
        <h2 id="never">What Agate does not conclude</h2>
        <ul>
          <li>
            <strong>Who owns or controls an address.</strong> Transfers between two addresses do not prove a common owner, and Agate does not connect addresses to people.
          </li>
          <li>
            <strong>Why something happened.</strong> A record shows what moved. It does not show intent.
          </li>
          <li>
            <strong>What a token is worth or will be worth.</strong> The prices Agate shows are a market data service&apos;s record of past trades in one pool, repeated with their source. They are not a valuation by
            Agate and say nothing about a later price. A smaller supply is not a higher price.
          </li>
          <li>
            <strong>What happened inside a privacy protocol.</strong> Agate reads public records and does not try to undo what such a protocol hides.
          </li>
        </ul>
      </div>
    </article>
  );
}
