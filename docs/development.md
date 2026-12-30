# Development

## Set up

You need Node.js 22, version 22.18 or later, because the brand script runs TypeScript files directly.

```bash
npm install
npm run dev
```

Agate has two halves: the site, and the partner that answers what is looked up. `npm run dev` starts both. The first time it also makes the partner's key, which goes into `.env.partner` and `.env.local`. The development server prints the address it runs at. Open it and paste a token's address or a wallet.

## Settings

Agate runs without any of these. The public Solana endpoints it then uses are slow and rate-limited, they do not keep full history, and they refuse some requests. For anything beyond trying it out, set a provider.

| Variable | Half | Purpose |
| --- | --- | --- |
| `HELIUS_API_KEY` | partner | Helius API key. Used first when set |
| `SOLANA_RPC_URL` | partner | Any other Solana mainnet JSON-RPC URL |
| `AGATE_DISABLE_PUBLIC_RPC` | partner | Set to `1` to stop falling back to public endpoints |
| `COINGECKO_API_KEY` | both | A CoinGecko API key for prices and the trending list. They are read from GeckoTerminal's keyless interface, at about five calls a minute, and a free key takes what does not fit there. A paid key takes everything |
| `COINGECKO_API_PLAN` | both | `pro` for a key of a paid plan. A free key needs nothing here |
| `COINGECKO_CALLS_PER_MINUTE` | both | What the key's plan allows in a minute. 30 when empty |
| `AGATE_SITE_URL` | site | Public address of the site once it has its own domain |
| `NEXT_PUBLIC_OPEN_LOOKUPS` | site | Set to `1` when building a copy without a partner, so that it answers lookups itself and [says so](private-lookups.md#a-copy-without-a-partner) |
| `NEXT_PUBLIC_AGATE_MINT` | site | The mint address of $AGATE, once it exists. The pages show it from the next build on. A value that is no Solana address stops the build |
| `GITHUB_TOKEN` | site | A GitHub token without any permissions, for reading the project's newest commits. Without one GitHub allows 60 calls an hour, shared with every other sender on the same address |
| `AGATE_ALLOW_INDEXING` | site | Set to `1` to let search engines list the site. Without it every answer asks them not to |

The settings that join the two halves are listed under [private lookups](private-lookups.md#running-a-partner). `npm run partner:key` writes them for a copy on your own machine.

Only `NEXT_PUBLIC_PARTNER_KEY`, `NEXT_PUBLIC_OPEN_LOOKUPS` and `NEXT_PUBLIC_AGATE_MINT` reach the browser. The first locks and cannot open, the second is a switch, the third is public by nature. Never give another setting that prefix, and never commit `.env.local` or `.env.partner`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server and partner |
| `npm run build` | Production build of the site |
| `npm run start` | Serve the production build, with the partner beside it |
| `npm run partner:key` | Make a new key for the partner. Build the site again afterwards |
| `npm run partner:build` | Bundle the partner into `dist/partner.mjs` |
| `npm run partner:edge` | Bundle the partner as a function for hosts such as Supabase |
| `npm run partner` | Bundle the partner and start it alone |
| `npm test` | Unit and property tests, no network needed |
| `npm run test:live` | Checks against Solana mainnet |
| `npm run typecheck` | Generate the route types, then run TypeScript without emitting |
| `npm run lint` | ESLint |
| `npm run ranking` | Who leads the ranking of the game, how evenly they hit and where a prize would go. `npm run ranking -- remove Name` takes a player out |
| `npm run brand` | Rebuild the brand files and app icons |
| `npm run build-log` | Read the git history and the number of tests into the file the home page starts from |

## Tests

- `npm test` needs no network. Parsing, treasury and network tests read recorded mainnet transactions from `tests/fixtures/`. The market tests read made-up answers in the source's shape, because the source's terms do not allow keeping its data.
- Arithmetic and layout rules are held by property tests.
- The provider layer runs against stand-ins that limit, fail, hang, answer nothing or keep only part of the history.
- `tests/private.test.ts` sends lookups the whole way from the browser's code to the partner's and writes down what each side gets to see.
- `npm run test:live` checks the built-in names against the chain and is not part of the default run.

On GitHub, [`checks.yml`](../.github/workflows/checks.yml) runs the type check, the lint, the tests, a production build and both bundles of the partner on every push to `main` and on every pull request. None of them needs a key.

## The build log

The home page shows the project's own commits. `npm run build-log` runs the tests, reads the commits from git and writes both into `src/content/build-log.json`. The site adds the commits made after that by itself: `/api/commits` asks GitHub for them at most once in ten minutes. Run the command before a deployment all the same and commit the result. It is what the page shows when GitHub cannot be read, and the number of tests comes only from there.

## Hosting

The two halves belong on two hosts. The site is an ordinary Next.js build, `npm run build` and `npx next start`. The partner is the file `dist/partner.mjs`, or a function on a host such as [Supabase](private-lookups.md#running-a-partner). Put the settings into each host's own settings page. The preview is a Vercel project that is deployed by hand and is not connected to this repository.

Run Agate behind a proxy that sets the visitor's address itself. The request limit relies on it, as [SECURITY.md](../SECURITY.md) explains.
