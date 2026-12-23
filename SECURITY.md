# Security

Agate reads public chain data and shows it. It holds no funds and no accounts, never asks for a wallet connection, and builds, signs or sends no transaction. What it has to protect is narrower: the provider key on the server, the privacy of the person looking something up, and the accuracy of what a page says.

## Reporting a problem

Please do not describe a vulnerability in a public issue. Use "Report a vulnerability" on this repository's Security tab, which opens a private report to the maintainer. If that button is not there, open an issue that only says you have a security report, without any detail, and you will be given a private way to send it.

A useful report says what you did, what happened and what you expected, with the address, signature or request that shows it.

## What counts

- Reading a provider key or any other server-side value from the browser, an API answer or an error message.
- Making the server contact a host other than its configured RPC providers and GeckoTerminal.
- Making the API pass on a request it was not built for, such as an RPC method of your choice, or getting around the request limit in a way the limits below do not already describe.
- Script or markup that runs in a visitor's browser, for example through a token's name or symbol. Both are text a token's creator chose.
- A page that loads anything from another origin, or tells another site which address someone looked up.
- A wrong figure: an amount, a direction, an owner or a share that the transaction it points to does not support. Agate asks to be trusted on what it read, so a wrong number is a security problem here.

## What does not

- The public RPC endpoints and GeckoTerminal themselves, and what they answer.
- A preview that is slow or limited because it runs on public endpoints.
- The legal pages. They are drafts and say so.

## What the code does about it

| Measure | Where |
| --- | --- |
| Keys are read on the server only. The modules that talk to a provider import `server-only`, so the build fails if one is pulled into browser code. | `src/lib/solana/rpc.ts`, `src/lib/market/geckoterminal.ts` |
| Every API route checks its input before a request leaves the server. | `src/lib/solana/validate.ts`, `src/app/api/` |
| Requests are limited per connection. Errors have one fixed shape, and every answer says how long it may be cached. | `src/lib/server/respond.ts` |
| A provider's own error text goes to the server log. The visitor gets a message written for them. | `src/lib/server/respond.ts` |
| The server contacts fixed hosts only. It never fetches a web address taken from a request, and never loads a token's image or the metadata file a token links to. What a request can put into a call to the market source is a Solana address that passed the check. | `src/lib/solana/rpc.ts`, `src/lib/market/geckoterminal.ts` |
| Every answer carries a Content-Security-Policy that allows this origin and nothing else, and a referrer policy that keeps a looked-up address from other sites. | `next.config.ts`, checked by `tests/headers.test.ts` |
| No cookies. The browser stores at most three `localStorage` keys, and they never leave the device. | `src/lib/client/storage.ts` |

## Known limits

- The request limit is counted in the memory of one server process. A host that runs several processes gives a connection its budget on each of them. The count of calls to the market source is kept the same way, so several processes together can send it more than one would.
- A connection is recognised by the address the host's proxy reports (`X-Vercel-Forwarded-For`, then `X-Forwarded-For`, then `X-Real-IP`). Behind a proxy that passes on a header the visitor wrote, the limit can be dodged. Run Agate behind a proxy that sets these headers itself.
- The Content-Security-Policy allows inline scripts, because pages are prerendered and have no request in which a nonce could be made. `docs/decisions.md` has the reasoning.
