<h1 align="center">Agate</h1>

<p align="center"><b>Look up any wallet. No server knows it was you.</b><br>
A Solana explorer that shows who holds a token, who just traded it and where value went, with the two halves of every search kept on two servers.</p>

<p align="center">
  <a href="https://useagate.com"><img alt="Live preview" src="https://img.shields.io/badge/live-preview-8a573b?style=flat-square&labelColor=2a2421"></a>
  <img alt="Network: Solana mainnet" src="https://img.shields.io/badge/network-Solana%20mainnet-8a573b?style=flat-square&labelColor=2a2421">
  <img alt="Access: read-only" src="https://img.shields.io/badge/access-read--only-8a573b?style=flat-square&labelColor=2a2421">
  <a href="https://useagate.com/treasury"><img alt="$AGATE: the contract address is published on useagate.com" src="https://img.shields.io/badge/%24AGATE-see%20useagate.com-8a573b?style=flat-square&labelColor=2a2421"></a>
  <a href="https://x.com/AgateOnChain"><img alt="@AgateOnChain on X" src="https://img.shields.io/badge/X-%40AgateOnChain-8a573b?style=flat-square&labelColor=2a2421"></a>
</p>

<p align="center">
  <a href="https://useagate.com/roots"><b>Open the explorer</b></a> ·
  <a href="#no-server-knows-it-was-you">Private lookups</a> ·
  <a href="#how-to-read-the-stone">How to read the stone</a> ·
  <a href="#what-agate-knows">What Agate knows</a> ·
  <a href="#run-it">Run it</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <img src="docs/images/private.jpg" width="100%" alt="A section of the home page: Your searches say more than your wallet does. Below it a cut stone broken in two. The left half is shut and covered with encrypted bytes: Agate gets this half, it sees you, not the wallet. The right half shows the bands of the stone: a partner gets this half, it sees the wallet, not you.">
</p>

> **Status: early preview.** The live preview uses private lookups since 25 December 2026. Its partner runs on a second host and is, for now, run by Agate as well. The site [says](https://useagate.com/docs/private-lookups) what that protects from and what it does not. $AGATE does not exist yet, and whatever trades under that name today does not come from this project. The contract address will be published on the [site](https://useagate.com/treasury) first.

## No server knows it was you

An explorer learns two things at once: who asks, by the IP address, and what is asked, by the wallet. Whoever looks up the same small wallet every morning probably owns it.

Agate takes the two apart. Your browser seals the question for a partner. Agate passes it on without being able to open it, and the partner answers without being told who asked.

| | Agate | The partner |
| --- | --- | --- |
| Your IP address and browser | sees it | does not |
| The wallet, token or transaction you look up | does not | sees it |

It is an open standard, [Oblivious HTTP](https://www.rfc-editor.org/rfc/rfc9458), and no cryptography is written here. What you look up is not in the address of the page either: it stands behind the `#`, which browsers never send. Open the network view of your browser and search for the wallet. It is in none of the requests.

It hides your looking, not your trading. [`docs/private-lookups.md`](docs/private-lookups.md) says who sees what, what stays visible and which test holds each rule.

## What it draws

<p align="center">
  <img src="docs/images/cover.jpg" width="100%" alt="Agate: See who holds it. See who bought. See who sold. Next to the words, a made-up token drawn as a cut stone with its pools, holders, buyers and sellers.">
</p>

Agate draws a token as a cut stone. The pools lie around the core, the largest holders around the pools, and everyone who just traded sits at the rim, each with what it holds. Paste a wallet instead, and Agate draws where its funds came from and where they went.

| You want to | Go to |
| --- | --- |
| See who holds a token and who just traded it | [Roots explorer](https://useagate.com/roots) |
| Open one of the ten tokens trending this hour | [Projects](https://useagate.com/projects) |
| Play a song on the stone and enter the ranking | [Play](https://useagate.com/play) |
| See what is published about $AGATE so far | [Treasury](https://useagate.com/treasury) |
| Know what Agate sees of a lookup, and what it does not | [`docs/private-lookups.md`](docs/private-lookups.md) |
| Know how a transaction becomes a line | [Methodology](https://useagate.com/docs/methodology) |
| Know where the data comes from | [Data sources](https://useagate.com/docs/data-sources) |
| Understand how the pieces fit | [`docs/architecture.md`](docs/architecture.md) |
| Read why it was built this way | [`docs/decisions.md`](docs/decisions.md) |
| Report a vulnerability or a wrong figure | [`SECURITY.md`](SECURITY.md) |
| Change the code | [`CONTRIBUTING.md`](CONTRIBUTING.md) |

## Try it

There is nothing to connect and nothing to sign.

1. Open the [explorer](https://useagate.com/roots) and paste a token's address, a wallet or a transaction signature.
2. Select the token in the middle to see who holds how much. Select an address or a line to see the transfers behind it, each with its signature.
3. Press *Replay the transfers* to watch them in the order they happened.
4. Leave the page open. Agate looks at the chain every 20 seconds, and new trades appear by themselves.

<p align="center">
  <img src="docs/images/token.jpg" width="100%" alt="The explorer with a real token open: the network drawn on the stone, and beside it the number of buyers and sellers, the largest owners with their shares and the latest trades.">
</p>
<p align="center"><sub>A real token in the explorer, read from Solana mainnet on 24 December 2026. It is an example and has no connection to Agate. <a href="https://useagate.com/roots/A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS">Open it</a>.</sub></p>

## How to read the stone

| Where | Who |
| --- | --- |
| Core | The token itself |
| Inner band | Accounts a program controls: liquidity pools, vaults, bonding curves |
| Middle band | The owners of the largest accounts, each with its share of the supply |
| Rim | Everyone else who bought, sold or received the token in the transactions read so far |

A green line is a buy, a red line is a sale and a yellow line is a burn. A filled dot still holds the token, an open one holds none.

A wallet opens as its roots. Value arrives from the left and leaves to the right, and every address can be followed one step further, back to where a wallet got its first SOL.

<p align="center">
  <img src="docs/images/holders.jpg" width="49%" alt="The illustration of a token's network with the list of who holds the token, from a liquidity pool with 18 percent down to a holder with 1.6 percent.">
  <img src="docs/images/wallet.jpg" width="49%" alt="The illustration of a wallet's roots: two addresses pay the wallet, the wallet pays two others, and one of them is followed one step further.">
</p>
<p align="center"><sub>Who holds a token, and where a wallet's funds go. Both are illustrations from the home page with made-up figures.</sub></p>

Every token opens with a holder check: one percentage for its largest wallets, and the signs behind it. Agate looks for wallets of the creator, buyers from the creation block, wallets with the same first funder, bots and brand-new wallets. Nothing is weighted, so the sum can be checked by hand.

The pressure test asks what happens when they sell. Pick wallets, and Agate works out from the token's pools what they would be paid and what would be left of the price. A share that is worth 83 SOL at today's price can bring 47. Type your own amount to see what it brings before and after them.

For a token launched on pump.fun, Raydium LaunchLab or bond.rip, Agate also reads the block it was created in: how much of the supply was bought there, by which addresses, and what they hold now.

## What Agate knows

| Kind of statement | What it rests on |
| --- | --- |
| Read from the chain | Transfers, burns, balances, owners and supply, from finalized transactions. Each transfer leads to its signature |
| Derived by Agate | Sums, shares and matches, computed from those transactions in whole base units |
| Stated by someone else | Trending tokens and price histories come from GeckoTerminal, and the source is named beside them |
| Not claimed | Who controls an address. A transfer between two wallets does not show that they belong to the same person |

The holder check is such a sum: the part of the largest wallets' tokens that sits with wallets showing no warning sign. Agate gives no price predictions and no advice to buy or sell.

## The rest of the site

The Play page is a game: hit the stone in time, play the melody, and it opens layer by layer. The ranking takes a name and nothing else. The server works out every score from the single hits, and nothing about a player touches a lookup.

The treasury page belongs to Agate's own token. Once $AGATE exists, it lists every fee claim, where each claim was sent and every burn, read from the wallets Agate publishes. Until then it says what is not published yet.

<p align="center">
  <img src="docs/images/home.jpg" width="49%" alt="Tiles on the home page: the game on its rough stone, a wallet with what came in and what went out, the 40 largest accounts of a token and a cut stone.">
  <img src="docs/images/treasury.jpg" width="49%" alt="The treasury page before launch: the route creator fees will take, drawn as dotted lines because nothing has moved yet.">
</p>
<p align="center"><sub>The home page, and the treasury page before the launch.</sub></p>

## Known limits

- Solana mainnet only.
- A page shows what has been read so far. History is read newest first, and every view says how far back it reaches.
- Private lookups hide what you asked, not when. While one party runs both Agate and its partner, that party could compare the times.
- Without a provider key, the partner reads public endpoints. They are slow, and finding the largest accounts of a widely held token can take up to a minute.
- The creation block is read for tokens launched on pump.fun, Raydium LaunchLab and bond.rip only.
- The pressure test reads the pools of pump.fun, PumpSwap, Raydium, Orca and Meteora, without open limit orders. It reads the eight largest pools of a token and gives no result when more of it is known to lie elsewhere.
- Prices and the trending list are read without a key first, which allows about five calls a minute. A public launch needs a CoinGecko key for the rest: set `COINGECKO_API_KEY` on both halves. A free key is limited to 10,000 calls a month.
- The preview is updated by hand and can be behind this repository.
- The legal pages are drafts that still need an operator and a lawyer's review.

## What's in here

```
src/app/          pages, and the route that passes sealed questions on
src/partner/      the partner: opens a question, reads Solana, seals the answer
src/components/   the interface, one folder per feature
src/lib/          reading the chain, networks, holders, prices, treasury
tests/            unit and property tests on recorded real transactions
docs/             architecture, development, decisions, pictures
public/brand/     logo, banner and profile picture
supabase/         the partner's settings for a host of functions, and its key
scripts/          starting both halves, the key, brand files and the build log
CHANGELOG.md      what changed, day by day
```

## Run it

With Node.js 22.18 or a later 22 release:

```bash
git clone https://github.com/AgateOnChain/agate.git
cd agate
npm install
npm run dev
```

The last command makes a key, starts the partner and the site, and prints the address the site runs at. It works without any configuration. With a Helius key in `.env.partner` it no longer depends on the public endpoints. See [`.env.example`](.env.example) and [`docs/development.md`](docs/development.md).

The checks that run on every push:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run partner:build
npm run partner:edge
```

## Contributing and support

Bug reports and ideas are welcome as [issues](https://github.com/AgateOnChain/agate/issues). Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) before a pull request, and report anything described in [`SECURITY.md`](SECURITY.md) privately. News is on X: [@AgateOnChain](https://x.com/AgateOnChain).

## Rights

No open-source licence has been chosen yet, so the code is published for reading and review only. Agate is not affiliated with Solana, GeckoTerminal or any token it shows.

Nothing Agate shows is financial advice.
