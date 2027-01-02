# Architecture

Agate is a Next.js application and a small partner server beside it, both without a database for what they read. It holds no funds and no accounts. The only thing it keeps about anyone is the ranking of its game, for players who enter it.

```mermaid
flowchart LR
  Browser["Browser<br/>pages, networks, watchlist"]
  Site["Agate<br/>pages, passes sealed questions on, limits requests"]
  Partner["Partner<br/>opens questions, checks input, caches"]
  Rpc["Solana RPC providers<br/>Helius, a custom URL, public endpoints"]
  Market["GeckoTerminal<br/>trending tokens, price histories"]
  Browser -- "sealed question" --> Site
  Site -- "sealed question, nothing about the visitor" --> Partner
  Partner -- "JSON-RPC, finalized only" --> Rpc
  Partner -- "token address" --> Market
  Site -- "trending list" --> Market
  GitHub["GitHub<br/>the project's own commits"]
  Site -- "newest commits" --> GitHub
  Ranking["Redis database<br/>the ranking of the game"]
  Site -- "names, points, payout addresses" --> Ranking
```

The browser talks to Agate and to nothing else. A Content-Security-Policy enforces that, so neither the partner nor the providers nor GeckoTerminal nor GitHub ever see a visitor. Agate in turn cannot read what it passes on. [Private lookups](private-lookups.md) describes that part in full.

## From an address to a picture

1. The browser seals the question and sends it to `/ask`. Agate counts it and passes it to the partner.
2. The partner opens it, checks the address and asks the providers in order: Helius when a key is set, then a custom RPC URL, then two public endpoints.
3. Each finalized transaction is turned into movements between owners (`src/lib/solana/parse.ts`).
4. For a token, the largest accounts and their owners are read as well, and every address in the picture is asked what it holds now.
5. The browser builds the network from those movements, places it on the stone and draws it. While the page is open it asks for newer transactions every 20 seconds.

## The questions

The site itself answers `/ask`, which takes a sealed question, `/api/trending`, which gives the ten tokens trending over the last hour and is the same for everyone, `/api/commits`, which gives the project's own commits up to now, and the four routes of the game under `/api/play`. All limit requests per connection.

What can stand in a sealed question is the list below. Every one only reads and checks its input. The partner keeps an answer as long as the reading says, and holds a ceiling per kind of question for everybody together, because it cannot tell visitors apart.

| Question | Answers |
| --- | --- |
| `/api/account/[address]` | What an address is and what it holds |
| `/api/account/[address]/activity` | Its transactions as movements, newest first |
| `/api/account/[address]/funding` | Where it got its first SOL |
| `/api/origins?of=` | When up to five wallets were first used, and who paid for their start |
| `/api/token/[mint]` | A token's supply and the powers its mint allows |
| `/api/token/[mint]/holders` | The owners of the largest accounts |
| `/api/token/[mint]/balances` | What the addresses in the picture hold now |
| `/api/token/[mint]/launch` | The block a token from pump.fun, Raydium LaunchLab or bond.rip was created in |
| `/api/token/[mint]/pool?at=` | The pools the token trades in and what they pay at which price, for the pressure test. `at` names up to six accounts of exchanges that hold it |
| `/api/token/[mint]/price` | A price history from GeckoTerminal |
| `/api/tx/[sig]` | One transaction as movements |

## Where things are

```
src/app/            pages, the route for sealed questions and the trending list
src/partner/        the partner: its server, the envelope and one file per question
src/components/     interface, one folder per feature
src/lib/private/    what browser and partner share: sizes, algorithms, the key's fingerprint
src/lib/solana/     RPC providers, transaction parsing, labels, formatting
src/lib/graph/      a wallet's network: model, layout, look-alike addresses
src/lib/token/      a token's network: model, layout, lines, labels, holders, creation block
src/lib/roots/      the first-funding trace
src/lib/market/     trending list and price histories: readers, the count of calls, chart arithmetic
src/lib/play/       the game: songs, points, names. src/lib/server/play/ has its ranking
src/lib/treasury/   claims, splits, buybacks and burns
src/lib/registry/   Agate's own token, its wallets, its policy and its official links
src/lib/agate/      the stone: its shape, its colours and the lettering
src/lib/home/       what the figures on the home page draw
src/lib/build/      the project's own git history, as the home page shows it: the recorded part and what GitHub adds
src/content/        the build log that history starts from
```

## Rules every figure follows

- Amounts are whole base units. There is no floating point in any calculation.
- Token accounts are resolved to the wallet or program account that owns them, and a movement between two accounts of one owner is not counted.
- The fee payer is recorded apart. Paying a fee does not make an account the owner of anything in the transaction.
- Failed transactions move nothing but the fee.
- Names for addresses come from a short list of publicly documented programs and mints, checked against mainnet, or, for Agate's own token, from what Agate has published, shown with its source.
- A line means that transfers were observed between two addresses. Addresses that bought in the same block or traded with the same pool are not said to belong together.

## Market data

Trending tokens and price histories are the two things not read from the chain. They come from GeckoTerminal's public API. Every field is checked and each answer is kept for five minutes, so all visitors share one reading. The site reads the list and the partner the price histories. Without a key the API allows about five calls a minute. The server counts every call and stops at five, three of them at most for price histories, and a visitor who meets a used-up minute is told how long to wait.

The count is kept per server process, so a host that runs several can still reach the limit. A public launch needs a CoinGecko key. With `COINGECKO_API_KEY` set on both halves, a question that the open interface has no room for, or turns away, goes to CoinGecko with the key in a header, and the count follows what the key's plan allows: 30 a minute unless `COINGECKO_CALLS_PER_MINUTE` says otherwise. The open interface stays first because a free key also has a limit for the month. A key that is refused is left alone for a minute, then for twice as long each time, up to an hour. A key of a paid plan is asked alone.

## Privacy

No cookies, no analytics, no third-party scripts, fonts or images. Recent searches and the watchlist stay in the browser's local storage. What someone looks up is sealed in the browser and stays unknown to Agate: see [private lookups](private-lookups.md). For a price history, GeckoTerminal is told the token's address and nothing about the visitor.
