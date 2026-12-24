# Development

## Set up

You need Node.js 22, version 22.18 or later, because the brand script runs TypeScript files directly.

```bash
npm install
cp .env.example .env.local
npm run dev
```

The development server prints the address it runs at. Open it and paste a token's address or a wallet.

## Settings

Agate runs without any of these. The public Solana endpoints it then uses are slow and rate-limited, they do not keep full history, and they refuse some requests. For anything beyond trying it out, set a provider.

| Variable | Purpose |
| --- | --- |
| `HELIUS_API_KEY` | Helius API key. Used first when set |
| `SOLANA_RPC_URL` | Any other Solana mainnet JSON-RPC URL |
| `AGATE_DISABLE_PUBLIC_RPC` | Set to `1` to stop falling back to public endpoints |
| `AGATE_SITE_URL` | Public address of the site once it has its own domain |
| `AGATE_ALLOW_INDEXING` | Set to `1` to let search engines list the site. Without it every answer asks them not to |

They are read on the server only. Never prefix them with `NEXT_PUBLIC_`, and never commit `.env.local`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm test` | Unit and property tests, no network needed |
| `npm run test:live` | Checks against Solana mainnet |
| `npm run typecheck` | Generate the route types, then run TypeScript without emitting |
| `npm run lint` | ESLint |
| `npm run brand` | Rebuild the brand files and app icons |
| `npm run build-log` | Read the git history into the file the home page shows it from |

## Tests

- `npm test` needs no network. Parsing, treasury and network tests read recorded mainnet transactions from `tests/fixtures/`. The market tests read made-up answers in the source's shape, because the source's terms do not allow keeping its data.
- Arithmetic and layout rules are held by property tests.
- The provider layer runs against stand-ins that limit, fail, hang, answer nothing or keep only part of the history.
- `npm run test:live` checks the built-in names against the chain and is not part of the default run.

On GitHub, [`checks.yml`](../.github/workflows/checks.yml) runs the type check, the lint, the tests and a production build on every push to `main` and on every pull request. None of them needs a key.

## The build log

The home page shows the project's own commits. `npm run build-log` runs the tests, reads the commits from git and writes both into `src/content/build-log.json`. Run it before a deployment and commit the result.

## Hosting

`npm run build`, then `npm run start`. The preview is a Vercel project that is deployed by hand and is not connected to this repository. Put the settings into the host's own settings page.

Run Agate behind a proxy that sets the visitor's address itself. The request limit relies on it, as [SECURITY.md](../SECURITY.md) explains.
