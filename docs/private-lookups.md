# Private lookups

An explorer normally learns two things at once: who asks, by the IP address, and what is asked, by the wallet. Together they say which wallets a person cares about, and often which one is theirs. Agate takes the two apart.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Agate
  participant P as Partner
  participant S as Solana RPC
  Note over B: seals the question for the partner
  B->>A: sealed question
  Note over A: sees who asks, cannot open it
  A->>P: sealed question, nothing about the visitor
  Note over P: opens it, does not know who asked
  P->>S: address or signature
  S-->>P: chain data
  P-->>A: sealed answer
  A-->>B: sealed answer
  Note over B: opens the answer
```

This is Oblivious HTTP, [RFC 9458](https://www.rfc-editor.org/rfc/rfc9458), with Agate as the relay and the partner as the gateway. No cryptography is written here: the envelope comes from [`ohttp-ts`](https://github.com/thibmeu/ohttp-ts), the algorithms (P-256, HKDF-SHA256, AES-128-GCM) from the browser itself.

## Who sees what

| | Agate | Partner | RPC provider |
| --- | --- | --- | --- |
| IP address, browser | yes | no | no |
| Address or signature looked up | no | yes | yes |
| The answer | no | yes | yes |
| That someone asked, and when | yes | yes | yes |

## How it is kept that way

| Rule | Where | Held by |
| --- | --- | --- |
| Every question except the trending list is sealed before it leaves the browser. | `src/lib/client/api.ts`, `src/lib/client/private.ts` | `tests/private.test.ts` |
| The page's own address keeps what is looked up behind the `#`, which browsers do not send. No route of the site has a place for an address. | `src/lib/look.ts`, `src/lib/client/look.ts` | `tests/private.test.ts` |
| Agate passes on the sealed bytes and one header. No IP address, browser, cookie or referrer goes with them. | `src/app/ask/route.ts` | `tests/private.test.ts` |
| Questions are filled up to 512, 2,048 or 8,192 bytes. Answers are compressed and filled up to one of five sizes. | `src/lib/private/frame.ts` | `tests/private.test.ts` |
| Addresses are taken out of everything the server or the partner writes into a log. | `src/lib/server/log.ts` | `tests/private.test.ts` |
| A copy that lost its partner answers no lookup. It never falls back to asking in the open. | `src/lib/client/private.ts`, `src/app/ask/route.ts` | `tests/private.test.ts` |

## What it does not hide

- **What a wallet does.** Solana is public. Only the looking is hidden.
- **The time.** Agate and the partner both see when something was asked. Whoever holds the records of both can compare them. The partner should therefore be run by someone other than Agate. While one party runs both, the split protects against a break-in or a leaked log on one side, not against that party.
- **The kind of page, the number of questions and the rough size of the answers.** Agate sees these.
- **Links to other explorers.** They are ordinary links.
- **Links from before 25 December 2026.** They carry the address in the path. The server forwards them to the new page and sees the address when it does.
- **The page itself.** The browser runs the code Agate delivers. A changed page could give a lookup away.
- **Recorded traffic, if the partner's key is ever stolen.** The key pair is used until it is replaced. `npm run partner:key` makes a new one.

## The key

`npm run partner:key` makes 32 random bytes and works the key pair out from them. The secret goes into `.env.partner`, the public half into `.env.local`, from where it is built into the site. The partner answers `GET /` with its public key and a short fingerprint, and the site prints the same fingerprint on its page about private lookups, so anyone can compare the two.

A page that was built for an older key is told to reload.

## Running a partner

The partner is one file without dependencies, for any host that runs Node.js 22:

```bash
npm run partner:build
PARTNER_SEED=… PARTNER_TOKEN=… node dist/partner.mjs
```

| Variable | Set on | Purpose |
| --- | --- | --- |
| `PARTNER_SEED` | partner | The secret. 32 bytes in base64 |
| `PARTNER_KEY_ID` | partner | 1 to 255, raised with every new key |
| `PARTNER_TOKEN` | both | Lets only this copy of Agate ask |
| `HELIUS_API_KEY`, `SOLANA_RPC_URL`, `AGATE_DISABLE_PUBLIC_RPC` | partner | How it reads Solana |
| `COINGECKO_API_KEY`, `COINGECKO_API_PLAN`, `COINGECKO_CALLS_PER_MINUTE` | both | A key for prices and the trending list. Optional |
| `PARTNER_URL` | site | Where the partner is |
| `NEXT_PUBLIC_PARTNER_KEY` | site, when it is built | The public half of the key |
| `AGATE_PARTNER_OPERATOR` | site, when it is built | Who runs the partner, as the pages name them. `Agate` when it runs both halves itself: the pages then say what that does not protect from |

For a host that starts a function for every request there is a second build. This is how it goes to [Supabase](https://supabase.com/docs/guides/functions), whose free plan is enough for a small site:

```bash
npm run partner:edge
npx supabase link --project-ref …
npx supabase db push
npx supabase functions deploy partner --use-api
```

`db push` runs `supabase/migrations`. The project then makes the partner's key itself and keeps it in its [vault](https://supabase.com/docs/guides/database/vault), where only the partner reads it. Nobody has to make, copy or paste the secret. Open `https://….supabase.co/functions/v1/partner` to see the public half: it is the site's `NEXT_PUBLIC_PARTNER_KEY`, and the address is its `PARTNER_URL`.

So that only your site may ask, give the vault the SHA-256 of the site's `PARTNER_TOKEN`. The partner compares hashes and never holds the token:

```sql
select vault.create_secret('<the SHA-256 in hex>', 'partner_token_sha256');
```

Without that entry the partner answers every caller. A `PARTNER_SEED` among the function's secrets wins over the vault, for a key you would rather make yourself.

`supabase/config.toml` switches off the host's own check of the caller, because the partner makes its own. A function that uses up its computing time is stopped by the host, so Agate passes a question on a second time when the partner answers with a server error.

Use a host other than the site's, and switch off request logs on both where the host allows it. The code writes none.

## A copy without a partner

A copy built with `NEXT_PUBLIC_OPEN_LOOKUPS=1` and without a partner's key answers lookups itself. Its server sees who asks and what is asked, so such a copy is not private and its pages do not say it is: the home page, the page about searches, the privacy text and the description of the site change with the setting. Three things stay as they are. What is looked up stands behind the `#`, the question travels inside the request and not in its address, and the code writes no search into a log.

It has to be switched on. A copy that was meant to be private never turns into one of these by losing a setting, and `tests/open-lookups.test.ts` holds that. What the table lists for reading Solana is then set on the site.
