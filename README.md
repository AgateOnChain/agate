# Agate

On-chain intelligence for Solana. Paste a wallet, a token mint or a transaction signature and follow where value went.

![A token drawn as a network: the token in the middle, two liquidity pools on the inner band, large holders and the wallets that bought or sold around them](docs/token-network.png)

The picture is the illustration from the home page. Its token is made up, so it shows no addresses and no amounts.

## What it does

- **Roots** draws the addresses a wallet exchanged value with as a network. Every line is a pair of addresses with the transfers, amounts, times and signatures behind it. Open a node to follow its outgoing or incoming transfers one step further, or trace where an address got its first SOL.
- **A token's network** opens when the address is a mint. The token stands in the middle, the accounts a program controls (pools, vaults, bonding curves) on the inner band, the owners of the largest accounts on the middle band, and every other address that moved the token in the loaded transactions outside. Every address shows what it holds as a share of the supply. Select the token to see who holds how much, replay the transfers in the order they happened, or read the same content as a list.
- **The creation block** of a token launched on pump.fun: how much of the supply was bought in the block the token was created in, by which addresses, and what those addresses hold now.
- **A token's price** in one pool, as GeckoTerminal reports it: candles drawn in ink with the last price, the change and the volume above them, a cursor that works with pointer, finger and keys, and the same candles as a table.
- **Projects** lists the ten tokens trending over the last hour, as GeckoTerminal ranks them. Each opens its network.
- **Treasury** is for Agate's own token. Once it exists, the page reads the wallets published for it and adds up what they claimed, where each claim was sent, and what was bought back and burned, each with its transaction.

Agate is read-only. It never asks for a wallet connection or a signature, and it shows what was observed: a transfer between two addresses does not prove that they belong to the same person. It gives no scores, no ratings and no price predictions.

## Run it

Requires Node.js 22, version 22.18 or later (the brand script runs TypeScript files directly).

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and paste an address.

Without any configuration Agate reads from public Solana endpoints. They are slow and rate-limited, they do not keep full history, and they refuse some requests. For anything beyond trying it out, set an RPC provider in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `HELIUS_API_KEY` | Helius API key. Used first when set. |
| `SOLANA_RPC_URL` | Any other Solana mainnet JSON-RPC URL. |
| `AGATE_DISABLE_PUBLIC_RPC` | Set to `1` to stop falling back to public endpoints. |
| `AGATE_SITE_URL` | Public address of the site once it has its own domain. |
| `AGATE_ALLOW_INDEXING` | Set to `1` to let search engines list the site. Without it every answer asks them not to. |

These are read on the server only. Never prefix them with `NEXT_PUBLIC_`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm test` | Unit and property tests, no network needed |
| `npm run test:live` | Checks against Solana mainnet |
| `npm run typecheck` | Generates the route types, then runs TypeScript without emitting |
| `npm run lint` | ESLint |
| `npm run brand` | Rebuild the brand files and app icons |
| `npm run build-log` | Read the git history into the file the home page shows it from |

## How it works

The browser talks to this site's own API and to nothing else. The API reads finalized transactions over JSON-RPC, turns each one into movements between owners, and returns them with cache headers and a per-connection request limit.

Two things are not read from the chain: the trending tokens and a token's price history come from GeckoTerminal's public API. The server fetches them, checks every field and keeps each answer for five minutes, so all visitors share one reading. The API is used without a key, which allows about five calls a minute. The server counts every call it sends there and stops at five, three of them at most for price histories. A price history is asked for when its section comes near the reader's screen, and a reader who meets a used-up minute is told how long to wait. Enough for a preview, see Limits.

```
src/app/            pages and the read-only API
src/lib/solana/     RPC providers, transaction parsing, labels, formatting
src/lib/graph/      a wallet's network: model, layout, look-alike addresses
src/lib/token/      a token's network: model, layout, lines, labels, holders, creation block
src/lib/roots/      the first-funding trace
src/lib/market/     the trending list and price histories: readers, the count of calls, chart arithmetic
src/lib/treasury/   claims, splits, buybacks and burns
src/lib/registry/   Agate's own token, its wallets and its policy
src/lib/home/       what the figures on the home page draw
src/lib/build/      the project's own git history, as the home page shows it
src/components/     interface, one folder per feature
tests/              tests, with recorded real transactions as fixtures
docs/               the reasons behind the main choices
```

A few rules hold everywhere:

- Amounts are whole base units. There is no floating point in any calculation.
- Token accounts are resolved to the wallet or program account that owns them, and a movement between two accounts of one owner is not counted.
- The fee payer is recorded apart. Paying a fee does not make an account the owner of anything in the transaction.
- Failed transactions move nothing but the fee.
- Names for addresses come from a short list of publicly documented programs and mints, checked against mainnet, or, for Agate's own token, from what Agate has published, shown with its source.
- A line in a network means that transfers were observed between two addresses. Addresses that bought in the same block or traded with the same pool are not said to belong together.

The method is described in full on the site under Docs, and the reasons behind the main choices are in [docs/decisions.md](docs/decisions.md).

## Checks

- `npm test` needs no network. Parsing, treasury and network tests read recorded mainnet transactions from `tests/fixtures/`. The market tests read made-up answers in the source's shape, because the source's terms do not allow keeping its data. Arithmetic and layout rules are held by property tests. The provider layer runs against stand-ins that limit, fail, hang, answer nothing or keep only part of the history.
- `npm run test:live` reads Solana mainnet. It checks the built-in names against the chain and is not part of the default run.
- On GitHub, [.github/workflows/checks.yml](.github/workflows/checks.yml) runs the type check, the lint, the tests and a production build on every push to `main` and on every pull request. None of them needs a key, and the build reads nothing from the chain.
- Interface work is looked at in a browser before it is committed: on a narrow and a wide screen, with the keyboard alone and with reduced motion. The scripts for those checks are not part of this repository.

## Privacy

No cookies, no analytics, no third-party scripts, fonts or images. A Content-Security-Policy restricts every page to this origin. Recent searches and the watchlist are kept in the browser's local storage and never leave the device. Market data is fetched by the server, so its source never sees a visitor. For a price history it is told the token's address.

## Security

Keys stay on the server, every API route validates its input and limits requests per connection, and the server contacts fixed hosts only: the configured RPC providers and GeckoTerminal. [SECURITY.md](SECURITY.md) says what counts as a security problem here and how to report one.

## Limits

- Solana mainnet only.
- What a page shows is what has been loaded so far. History is read newest first, a page at a time, and every view says how far back it reaches.
- Public endpoints refuse some requests and are slow. Finding the largest accounts of a widely held token takes up to a minute without a keyed provider. When something cannot be read, the page says so instead of showing a guess.
- The creation block is read for tokens launched on pump.fun only.
- The trending list and the price history, with their prices, volumes and counts, are GeckoTerminal's, not a reading of the chain. A place on the list or the shape of a chart is neither a recommendation nor a statement about a token.
- A price history shows one pool. The chart has no indicators and no drawing tools.
- Market data is read without a key. Its source allows about five calls a minute for each sending address and does not recommend the keyless interface for production. Agate's count of calls is kept per server process, so a host that runs several can still reach the source's limit, and a busy minute shows as a wait on the price section. A public launch needs a CoinGecko key sent from the server, which is not built yet.
- Agate does not identify people, rate projects or predict prices.

## Hosting

Agate is a Next.js application without a database: `npm run build`, then `npm run start`. The preview is a Vercel project that is deployed by hand and is not connected to this repository. Set the variables from the table above in the host's settings, never in a committed file.

## Status

Early. A preview runs at https://agate-preview.vercel.app and asks search engines not to list it. It is updated by hand and can be behind this repository. Agate's own token, $AGATE, does not exist yet. The treasury page shows a pre-launch state with no figures, and the mint address will be published there and on the home page. News is on X: [@AgateOnChain](https://x.com/AgateOnChain). The legal pages are drafts that still need an operator and a lawyer's review.

No licence has been chosen yet. Without one the usual copyright rules apply, and the code is not free to reuse.
