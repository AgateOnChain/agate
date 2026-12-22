# Agate

On-chain intelligence for Solana. Paste a wallet, a token mint or a transaction signature and follow where value went.

- **Roots** draws the addresses an address exchanged value with as a network. Every line is a pair of addresses with the transfers, amounts, times and signatures behind it. Open a node to follow its outgoing or incoming transfers one step further.
- **Treasury** reads the wallets a project has published and adds up what they claimed, where each claim was sent, and what was bought back and burned, each with its transaction.
- **Supply** keeps burned, locked and held tokens apart and names what every percentage is a share of.

Agate is read-only. It never asks for a wallet connection or a signature, and it shows what was observed: a transfer between two addresses does not prove that they belong to the same person.

## Run it

Requires Node.js 22.18 or later (the brand script runs TypeScript files directly).

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000 and paste an address.

Without any configuration Agate reads from public Solana endpoints. They are slow and rate-limited, and they do not keep full history. For anything beyond trying it out, set an RPC provider in `.env.local`:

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
| `npm run typecheck` | TypeScript without emitting |
| `npm run lint` | ESLint |
| `npm run brand` | Rebuild the brand files and app icons |

## How it works

The browser talks to this site's own API and to nothing else. The API reads finalized transactions over JSON-RPC, turns each one into movements between owners, and returns them with cache headers and a per-connection request limit.

```
src/app/            pages and API routes
src/lib/solana/     RPC providers, transaction parsing, labels, formatting
src/lib/graph/      the network model and its layout
src/lib/treasury/   claims, splits, buybacks and burns
src/lib/supply/     supply accounting in whole base units
src/lib/registry/   listed projects
src/components/     interface, one folder per feature
tests/              tests, with recorded real transactions as fixtures
```

A few rules hold everywhere:

- Amounts are whole base units. There is no floating point in any calculation.
- Token accounts are resolved to the wallet or program account that owns them, and a movement between two accounts of one owner is not counted.
- The fee payer is recorded apart. Paying a fee does not make an account the owner of anything in the transaction.
- Failed transactions move nothing but the fee.
- Names for addresses come from a short list of publicly documented programs and mints, checked against mainnet, or from what a project has published about itself, shown with its source.

The method is described in full on the site under Docs, and the reasons behind the main choices are in [docs/decisions.md](docs/decisions.md).

## Privacy

No cookies, no analytics, no third-party scripts, fonts or images. A Content-Security-Policy restricts every page to this origin. Recent searches and the watchlist are kept in the browser's local storage and never leave the device.

## Limits

- Solana mainnet only.
- What a page shows is what has been loaded so far. History is read newest first, a page at a time, and every view says how far back it reaches.
- Public endpoints refuse some requests, the largest accounts of a token among them. The page says so instead of showing a guess.
- Agate does not identify people, rate projects or predict prices.

## Status

Early. A preview runs at https://agate-preview.vercel.app and asks search engines not to list it. Agate's own token does not exist; the treasury page shows a pre-launch state with no figures. The legal pages are drafts that still need an operator and a lawyer's review.
