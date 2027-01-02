# Changelog

What changed for people who use Agate or work on it. There is no numbered release yet. The preview is updated by hand and can be behind this list.

## 2 January 2027

### Added

- The pressure test reads Orca Whirlpools, Meteora DLMM, Meteora DAMM v2, Meteora's launch curve, Raydium AMM v4 and Raydium Concentrated Liquidity. Before, a token that trades there had no result.
- A token with several pools is tested against all of them together, also when some pay in SOL and some in USDC.
- An address on the site that leads nowhere opens a page with the search field instead of a bare error.

### Changed

- The pressure test asks every exchange it reads for all pools of a token. Before, it only knew pools among the token's largest accounts, so widely held tokens were missing some or had no result. What is left out is named below the result. Tokens with more than about 5,000 pools, and the ones other tokens are paid in, such as SOL and USDC, get no result.

### Removed

- The block a token was created in is read for launches on pump.fun and Raydium LaunchLab, and for no other launchpad.

### Fixed

- A token that left its launch curve at Meteora is tested against its new pool, no longer against the empty curve.
- The curve a token is launched from is no longer named as another pool below the result of the pressure test.
- Screen readers can tell the search field in the bar from the one on the page, and the sizes on the brand page are a valid list.

## 1 January 2027

### Added

- Every token has a pressure test. Pick which of its largest wallets sell, and Agate works out from the pool what they would be paid, how far the price would fall and what your own tokens would still bring after them.

## 31 December 2026

### Fixed

- Two packages behind the lint check are updated, because the installed versions had published advisories. Neither is part of the site or the partner.

## 30 December 2026

### Added

- The price of a token can be shown over 8 hours, 2 days, 7 days or 90 days. Before, the age of its pool alone decided. Young pools offer the periods they are old enough for.

### Changed

- A free CoinGecko key now helps out instead of answering everything. Prices and the trending list come from the open interface first, and the key takes what does not fit there. Its calls last longer, and when they run out, prices are still read.

## 29 December 2026

### Added

- The Treasury page answers "Is this the real $AGATE?". Paste an address or a link to a token, and it is compared in your browser with the published one. Until the launch the answer is always no.
- Prices and the trending list can be read with a CoinGecko key. A copy without one shared about five calls a minute with every other sender on its host, so a busy hour ended in "wait" for everyone. The key stays on the servers.

### Changed

- The commits on the home page keep themselves up to date. They were as old as the last deployment before.
- The site no longer promises a fee split before the launch. It says that none is published.
- The security policy names every service Agate's servers contact, now with CoinGecko and GitHub. A test keeps its list of the files that send requests complete.

### Fixed

- The search takes a link copied from pump.fun, DEX Screener, GMGN, Birdeye or Jupiter and opens the token in it. Only links from explorers were read before.
- A name in the ranking is given back when the run it came with does not count. A used run could keep a name for nobody before.

## 28 December 2026

### Added

- One setting puts the contract address of $AGATE on every page that names it, before the fee wallets are published.
- The checks on GitHub also build the partner as a function, the form that hosts such as Supabase run. The README, the contribution guide and the pull request form list every check.

## 27 December 2026

### Added

- A demo page with a short recording: a token, its transfers and who holds it.
- Tokens from Raydium LaunchLab show who bought in the block they were created in, like those from pump.fun. The holder check uses it too.
- The shared accounts of Raydium and Meteora have names instead of bare addresses.

### Changed

- Lookups are about three times as fast without a key. Agate starts its calls to Solana together until a limit is near, instead of one every quarter of a second.

## 26 December 2026

### Changed

- The site has its own address, useagate.com. The old one still opens.

## 25 December 2026

### Added

- Rounds with a prize. While a contest is on, the ranking of the game starts from zero every 48 hours, and the Play page names the prize, the end of the round and the last winners.
- A game. On the Play page you hit a stone in time to nine songs, three tracks of our own and six famous melodies, and it opens layer by layer. Every song has four levels, faster and denser from Easy to Expert, and a harder one pays more points. A public ranking keeps the best run of every player, with a name and no account. A payout address is optional, and no wallet is ever connected.
- The holder check. Every token opens with one percentage: how much of what its largest wallets hold sits with wallets that show no warning sign. The signs behind it stand beside it.
- The name stands large at the end of every page.
- Private lookups. The browser seals every question, Agate passes it on without being able to read it, and a partner answers it without being told who asked.
- On the home page a stone breaks in two and shows who gets which half.
- "What Agate saw" at the foot of every address and transaction shows the last sealed question, byte for byte.
- A page about private lookups: who sees what, what stays visible and how to check it.
- A copy of Agate without a partner can answer lookups itself. It has to be switched on, and its pages then say what the server sees instead of calling a lookup private.
- Play is listed in the menu of the home page.
- A second build of the partner runs as a function on hosts such as Supabase. The project there makes the partner's key itself, so nobody handles the secret.
- The home page opens with two tiles, the game and a wallet to track, before anything is scrolled.

### Changed

- The promise of a private lookup is worded as what it is: no server knows who asked for what. Where Agate runs both servers, its pages say that too.
- What is looked up stands behind the `#` in the address bar, where no server sees it. Old links still open.
- Reading Solana moved from the site into the partner, a small server of its own. `npm run dev` starts both.
- Reading all accounts of a token takes a sixteenth of the computing it took before.
- Logs name no address.
- The storage page lists a fourth entry, for the game.
- A pool that was filled in the creation block no longer counts as a buyer of it.

## 24 December 2026

### Added

- Every network is drawn on a cut agate, and new trades appear by themselves while a page is open.
- Every holder in a token's picture shows what it holds, as a share of the supply or as an amount.
- The home page shows the project's own commits, day by day.
- GitHub, X and the contract address have a place in the header, the menu, the footer and on the home page. The address reads "Coming soon" until $AGATE is launched.
- This repository has an architecture page, a development guide, contribution rules and issue forms.

### Changed

- The whole site moved to grey stone with brown veins, and so did the logo, the banner and the profile picture.
- Product pages show what was found. How it was read is explained in the docs.

### Removed

- The supply calculator and the hand-picked list of other projects. Every token is now opened by its address or from the trending list.

## 23 December 2026

### Added

- A token opens as its own network, with its pools, its largest holders and everyone who just traded it.
- The creation block of a pump.fun token: who bought in it and what they hold now.
- The ten tokens trending over the last hour, from GeckoTerminal.
- A token's price history as a chart and as a table.
- A security policy, and checks on every push.

### Fixed

- Labels in a token's picture move to a free place instead of disappearing.
- A closed token account counts as empty instead of unread.

## 22 December 2026

### Added

- The Roots explorer for wallets, the transaction page and the token view.
- The treasury reading for Agate's own token: claims, splits, buybacks and burns.
- The watchlist, the documentation and the drafts of the legal pages.
- The read-only API, which reads Solana through several providers.
