# Architecture

Agate is one Next.js application without a database. It holds no funds, no accounts and no user data.

```mermaid
flowchart LR
  Browser["Browser<br/>pages, networks, watchlist"]
  Api["Agate's API<br/>checks input, limits requests, caches"]
  Rpc["Solana RPC providers<br/>Helius, a custom URL, public endpoints"]
  Market["GeckoTerminal<br/>trending tokens, price histories"]
  Browser -- "address or signature" --> Api
  Api -- "JSON-RPC, finalized only" --> Rpc
  Api -- "token address" --> Market
```

The browser talks to Agate's own API and to nothing else. A Content-Security-Policy enforces that, so neither the providers nor GeckoTerminal ever see a visitor.

## From an address to a picture

1. The API checks the address before any request leaves the server.
2. It asks the providers in order: Helius when a key is set, then a custom RPC URL, then two public endpoints.
3. Each finalized transaction is turned into movements between owners (`src/lib/solana/parse.ts`).
4. For a token, the largest accounts and their owners are read as well, and every address in the picture is asked what it holds now.
5. The browser builds the network from those movements, places it on the stone and draws it. While the page is open it asks for newer transactions every 20 seconds.

## The API

Every route is read-only, checks its input, limits requests per connection and says how long its answer may be cached.

| Route | Answers |
| --- | --- |
| `/api/account/[address]` | What an address is and what it holds |
| `/api/account/[address]/activity` | Its transactions as movements, newest first |
| `/api/account/[address]/funding` | Where it got its first SOL |
| `/api/token/[mint]` | A token's supply and the powers its mint allows |
| `/api/token/[mint]/holders` | The owners of the largest accounts |
| `/api/token/[mint]/balances` | What the addresses in the picture hold now |
| `/api/token/[mint]/launch` | The block a pump.fun token was created in |
| `/api/token/[mint]/price` | A price history from GeckoTerminal |
| `/api/tx/[sig]` | One transaction as movements |
| `/api/trending` | The ten tokens trending over the last hour, from GeckoTerminal |

## Where things are

```
src/app/            pages and the read-only API
src/components/     interface, one folder per feature
src/lib/solana/     RPC providers, transaction parsing, labels, formatting
src/lib/graph/      a wallet's network: model, layout, look-alike addresses
src/lib/token/      a token's network: model, layout, lines, labels, holders, creation block
src/lib/roots/      the first-funding trace
src/lib/market/     trending list and price histories: readers, the count of calls, chart arithmetic
src/lib/treasury/   claims, splits, buybacks and burns
src/lib/registry/   Agate's own token, its wallets, its policy and its official links
src/lib/agate/      the stone: its shape, its colours and the lettering
src/lib/home/       what the figures on the home page draw
src/lib/build/      the project's own git history, as the home page shows it
src/content/        the build log that history is written to
```

## Rules every figure follows

- Amounts are whole base units. There is no floating point in any calculation.
- Token accounts are resolved to the wallet or program account that owns them, and a movement between two accounts of one owner is not counted.
- The fee payer is recorded apart. Paying a fee does not make an account the owner of anything in the transaction.
- Failed transactions move nothing but the fee.
- Names for addresses come from a short list of publicly documented programs and mints, checked against mainnet, or, for Agate's own token, from what Agate has published, shown with its source.
- A line means that transfers were observed between two addresses. Addresses that bought in the same block or traded with the same pool are not said to belong together.

## Market data

Trending tokens and price histories are the two things not read from the chain. They come from GeckoTerminal's public API. The server checks every field and keeps each answer for five minutes, so all visitors share one reading. Without a key the API allows about five calls a minute. The server counts every call and stops at five, three of them at most for price histories, and a visitor who meets a used-up minute is told how long to wait.

The count is kept per server process, so a host that runs several can still reach the limit. A public launch needs a CoinGecko key sent from the server, which is not built yet.

## Privacy

No cookies, no analytics, no third-party scripts, fonts or images. Recent searches and the watchlist stay in the browser's local storage. For a price history, GeckoTerminal is told the token's address and nothing about the visitor.
