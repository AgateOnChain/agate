# Contributing to Agate

Agate asks people to trust what it read from the chain. A change is good when a reader can check what the page says against the transaction behind it.

No open-source licence has been chosen yet. By opening a pull request you agree that your contribution may be used in Agate under the licence the project adopts later.

## Ways to help

- **Report a bug** or **suggest an idea** with the [issue forms](https://github.com/AgateOnChain/agate/issues/new/choose).
- **Report a wrong figure or a vulnerability privately**, as described in [SECURITY.md](SECURITY.md). An amount, an owner or a share that its transaction does not support counts as a security problem here.
- **Send a pull request** for a bug, a test or the docs. For anything larger, open an issue first so the approach can be agreed on.

Never post a seed phrase, a private key or an API key anywhere. Agate never needs one from you.

## Before a pull request

[docs/development.md](docs/development.md) covers the setup. Run the checks that also run on GitHub:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run partner:build
npm run partner:edge
```

If a page changed, look at it on a narrow and a wide screen, with the keyboard alone and with reduced motion.

## Rules that hold everywhere

1. **Read only.** No wallet connection, no signature, no code that builds or sends a transaction.
2. **No claim about ownership.** A transfer between two addresses does not show that they belong to the same person, and no text may suggest it.
3. **No opinions and no predictions.** A figure about a token is a sum anyone can do again, its reasons stand beside it, and it is never called a chance of profit. The points of the game count hits in a song and nothing else.
4. **No made-up figures.** When something cannot be read, the page says so. Illustrations are labelled as illustrations.
5. **Whole base units.** Amounts are `bigint` or decimal strings from the provider to the screen.
6. **Keys stay on the server.** Nothing in the browser may carry one, and no page loads anything from another origin.
7. **Tests make no network calls.** Transactions come from recorded fixtures. Do not add GeckoTerminal's data to the repository, because its terms do not allow it.

## Style

- One purpose for each pull request. Say what changes for the reader first, then how it was checked.
- Commit subjects are sentences in the imperative, such as `Show who bought in the creation block`. They appear on the home page.
- Interface text is short and plain. How something was read belongs in the docs, not on the page.
- Add a line to [CHANGELOG.md](CHANGELOG.md) for anything a visitor would notice.

Please also read the [code of conduct](CODE_OF_CONDUCT.md).
