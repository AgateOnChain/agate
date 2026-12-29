# Security

Agate reads public chain data and shows it. It holds no funds and no accounts, never asks for a wallet connection, and builds, signs or sends no transaction. What it has to protect is narrower: the partner's key, the keys and tokens for the services it reads from, what players leave in the game's ranking, the privacy of the person looking something up, and the accuracy of what a page says.

## Reporting a problem

Please do not describe a vulnerability in a public issue. Use "Report a vulnerability" on this repository's Security tab, which opens a private report to the maintainer. If that button is not there, open an issue that only says you have a security report, without any detail, and you will be given a private way to send it.

A useful report says what you did, what happened and what you expected, with the address, signature or request that shows it.

## What counts

- Learning from Agate's side what a visitor looked up, or from the partner's side who the visitor is: from a request, an answer, a log or an error. What is known to stay visible is listed in [private lookups](docs/private-lookups.md#what-it-does-not-hide).
- Reading a provider key, a GitHub token or any other server-side value from the browser, an API answer or an error message.
- Reading a player's payout address in full, or changing or deleting an entry in the ranking without its key.
- Connecting a player to a lookup.
- Making the site or the partner contact a host other than each other, the configured RPC providers, GeckoTerminal or CoinGecko, GitHub's API for the project's own commits, the database of the game and the vault that keeps the partner's key.
- Making the partner pass on a request it was not built for, such as an RPC method of your choice, or getting around the request limit in a way the limits below do not already describe.
- Script or markup that runs in a visitor's browser, for example through a token's name or symbol. Both are text a token's creator chose.
- A page that loads anything from another origin, or tells another site which address someone looked up.
- A wrong figure: an amount, a direction, an owner or a share that the transaction it points to does not support. Agate asks to be trusted on what it read, so a wrong number is a security problem here.

## What does not

- The public RPC endpoints, GeckoTerminal, CoinGecko and GitHub themselves, and what they answer.
- A preview that is slow or limited because it runs on public endpoints.
- The legal pages. They are drafts and say so.

## What the code does about it

| Measure | Where |
| --- | --- |
| Lookups are sealed in the browser with Oblivious HTTP. Agate has no key to open them, and the partner is told nothing about the visitor. | `src/lib/client/private.ts`, `src/app/ask/route.ts`, `src/partner/handle.ts`, checked by `tests/private.test.ts` |
| Logs name no address: whatever is written goes through one function that takes them out. | `src/lib/server/log.ts` |
| Keys are read on the server only. The modules that talk to a provider import `server-only`, so the build fails if one is pulled into browser code. | `src/lib/solana/rpc.ts`, `src/lib/market/geckoterminal.ts`, `src/lib/build/github.ts` |
| Every question is checked before a request goes to a provider. | `src/lib/solana/validate.ts`, `src/partner/routes/` |
| Requests are limited per connection on the site and per kind of question at the partner. Errors have one fixed shape, and every answer says how long it may be cached. | `src/lib/server/respond.ts`, `src/partner/routes/index.ts` |
| A provider's own error text goes to the server log. The visitor gets a message written for them. | `src/lib/server/respond.ts` |
| The server contacts fixed hosts only. It never fetches a web address taken from a request, and never loads a token's image or the metadata file a token links to. What a request can put into a call to the market source is a Solana address that passed the check, and nothing from a request goes to GitHub. | `src/app/ask/route.ts`, `src/lib/solana/rpc.ts`, `src/lib/market/geckoterminal.ts`, `src/lib/build/github.ts`, `src/lib/server/play/store.ts`, `src/partner/vault.ts`, checked by `tests/security-policy.test.ts` |
| Every answer carries a Content-Security-Policy that allows this origin and nothing else, and a referrer policy that tells other sites nothing. | `next.config.ts`, checked by `tests/headers.test.ts` |
| No cookies. The browser stores at most four `localStorage` keys. Three never leave the device. The fourth holds the game's best runs and the key to a player's entry. | `src/lib/client/storage.ts` |
| A score is worked out on the server from the single hits. A run needs a signed ticket as old as the song is long, counts once, and is refused when it is more even than hands can be. | `src/lib/server/play/run.ts`, checked by `tests/play.test.ts` |
| A player's key is stored as a fingerprint only, and a payout address is answered in short and only to its player. | `src/lib/server/play/ranking.ts` |

## Known limits

- A program that plays like a person, with a person's timing, gets into the game's ranking. That is why the hits of every best run are kept: look at them with `npm run ranking` before a prize is paid.
- Whoever sees the traffic or the logs of both halves can match a question to a visitor by the time. The two should be run by different parties.
- The partner's key pair is used until it is replaced. If it were stolen, questions recorded before that could be opened.
- The request limit is counted in the memory of one server process. A host that runs several processes gives a connection its budget on each of them. The count of calls to the market source is kept the same way, so several processes together can send it more than one would.
- A connection is recognised by the address the host's proxy reports (`X-Vercel-Forwarded-For`, then `X-Forwarded-For`, then `X-Real-IP`). Behind a proxy that passes on a header the visitor wrote, the limit can be dodged. Run Agate behind a proxy that sets these headers itself.
- The Content-Security-Policy allows inline scripts, because pages are prerendered and have no request in which a nonce could be made. `docs/decisions.md` has the reasoning.
