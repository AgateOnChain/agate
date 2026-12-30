# Decisions and findings

Why Agate works the way it does, and what was found along the way. Everything here was true on 25 December 2026.

## Product

**Agate only reads.** It never connects a wallet, never asks for a signature and contains no code that builds or sends a transaction. An explorer that needs none of that should not ask for it, and it keeps the product clear of anything that could move a market.

**Nobody learns who looked at what.** An explorer sees who asks and what is asked, and the two together can name the owner of a wallet. A promise not to look would be worth little after a break-in, so the site is built not to know: it passes on sealed questions, and another server answers them. This is what sets Agate apart, and it comes before speed. A copy without a partner answers no lookup instead of asking in the open.

**Facts, derived figures and statements are kept apart.** Every figure is one of three things: read from the chain, computed by Agate from what it read, or stated by a project. The interface marks which. Who controls an address is never claimed, because a transfer cannot show it.

**One percentage, and it is a sum.** People want one figure for a token. A score with weights needs a judgement Agate cannot defend, and a chance of profit cannot be read from holders at all. So the holder check counts: the part of the largest wallets' tokens that sits with wallets showing none of five signs. Every sign is something the chain says, nothing is weighted, and the reasons stand beside the figure. What a mint allows stays out of it, because several of those powers are kept on purpose, by regulated stablecoins for example. A large holder stays out of it too: the largest wallets of an established token often belong to exchanges, and Agate has no reliable list of those.

**Finding: a long history is no sign of a good wallet.** The first version took wallets with 1,000 transactions or more for established ones and gave a token 100%. Its largest wallets were trading the token around the clock, a thousand times within a few hours each. That is how the bot sign came about.

**The treasury page belongs to Agate's own token.** It shows a pre-launch state with no figures until the token exists. Supply that was burned or locked is accounted for there and nowhere else. The launch has two steps: `NEXT_PUBLIC_AGATE_MINT` puts the address on every page at once, and `src/lib/registry/agate.ts` is the one place to fill in once the wallets are published. Between the two the page names the address and still shows no figures.

**No fee split is published.** `plannedSplit` is `null`, and the pages say that Agate does not publish how creator fees are split. They do not promise a split either.

**No hand-picked list of projects.** Such a list draws attention away from the wallets and looks like a recommendation. Every token is opened the same way, by its address or from the trending list.

**A token opens as its own network.** Whoever looks up a token wants to know who holds it and who just bought. A mint therefore opens as a picture of the token itself, not as the wallet view under another heading: the token in the middle, and selecting it answers who holds how much.

**Trending, and marked as someone else's figures.** The Projects page is the ten tokens trending over the last hour, the home page and the Roots start page show the first five, and the search field suggests them. The list is not read from the chain, so it is never shown in green, it names its source and the time it was read, and a place on it says nothing about a token.

**The creation block is shown as a fact, not as a verdict.** Launch tools call the share of a token bought in the block of its creation the bundle and read it as a sign of one hand behind many wallets. Agate shows what the block shows: which addresses it left with tokens, how much of the supply that was, and what those addresses hold now. It does not connect the buyers with each other.

## Data

**Finalized transactions only.** Every read uses commitment `finalized`. A figure that could still be rolled back would break the promise that each number leads to a transaction.

**Whole base units.** Amounts are `bigint` or decimal strings from the provider to the screen. Percentages are cut, not rounded, and say what they are a share of. Floating point appears only where something is drawn.

**How a transaction becomes movements.** The five rules are in the header of `src/lib/solana/parse.ts`. The two that matter most in practice: token accounts are resolved to their owners, so wrapping SOL or paying rent for an own account is not a transfer, and the fee payer is recorded apart from asset owners.

**SOL can move without a transfer instruction.** Programs debit their own accounts directly. Agate reports the difference between what the instructions explain and the recorded balance change as "program-settled", and names a counterparty only when exactly one other party changed by the opposite amount.

**Provider order.** Helius when a key is set, then a custom RPC URL, then two public endpoints. The public endpoints make the site usable before a key exists; they are slow and allow 40 calls of one method and 100 of all in ten seconds. Agate counts what it sends and starts calls together until a limit is near. Spacing them evenly, as it did at first, made a page with 30 calls wait eight seconds for no reason. Solana's endpoint is many machines that each count for themselves, so a call that one of them refuses is sent again after a moment instead of resting the whole endpoint.

**Finding: one public endpoint keeps only about a day and a half of history.** It answers older lookups with "not found", which is indistinguishable from "never existed". Requests that need complete history therefore go only to providers whose first available block is 0, asked with `getFirstAvailableBlock`. This rule has not been exercised with a keyed provider yet.

**Finding: public endpoints refuse `getTokenLargestAccounts`, and one of them can be asked another way.** Solana's own public endpoint answers `getProgramAccounts` filtered by mint. On 25 December 2026 it listed 2,138,104 accounts of one widely held token in 23 seconds. Agate asks for the eight bytes of each balance only, reads the answer as it arrives, keeps the 40 largest and forgets the rest, so memory stays small. It compares each balance where it stands in the answer and parses only the accounts it keeps, which made the reading sixteen times cheaper. A partner that runs as a function still stops after a million accounts, because its host allows two seconds of computing, and the page then says that the token has too many. One such reading runs at a time, a second visitor of the same token shares it, and the result is kept for a few minutes. A list that breaks off is an error, never a shorter list. With a keyed provider the node's own list of 20 is asked first.

**Finding: free endpoints do not replace a key.** On 23 December 2026 thirteen Solana endpoints that need no key were each asked six read-only calls. Four of them are calls Agate makes: the largest accounts of a token, the signatures of an address, the token accounts of an owner and the first block a node still has. Solana's own public endpoint answered all but the largest accounts. PublicNode answered three of the six and had a little over two days of history, Pocket answered four and had about ten hours. Tatum's anonymous gateway was the only one to return the largest accounts, at five requests a minute and without lists of signatures. The other nine wanted a key, turned the first request away, no longer offered Solana or failed. At the time the largest holders of a token stayed behind a keyed provider. The finding above changed that a day later. According to their documentation the free plans of Helius and of Alchemy serve the call. Neither was tried here, because each needs an account. Agate takes either one through `HELIUS_API_KEY` or `SOLANA_RPC_URL`.

**History is read newest first, a page at a time.** Every view says how far back it reaches. The treasury reading counts only the stretch that every wallet's loaded history covers, so totals of two wallets can be compared.

**What a history says it read.** A wallet's history is its own signature list plus those of a few of its token accounts. Only the first page lists the token accounts, so the browser keeps that page's count and adds up what later pages could not load; `addCoverage` in `src/lib/solana/coverage.ts` does both. On the first page a token account the provider refuses is left out and not counted as read. On an older page the same refusal fails the whole page, which the reader can try again: skipping the account there would end its history early, inside a stretch the page already calls loaded. The explorer reports that failure in a row of its own above the picture and keeps what it had loaded on screen: laid over the network, the message had roots running through it. When the token accounts cannot be listed at all, the page says so instead of showing none.

**What counts as a claim.** A successful transaction in which the income wallet received SOL, native or wrapped, by a transfer instruction from an account a program controls, without handing over a token in the same transaction. A sale is not a claim.

**What a burn cost.** The lamports the wallet spent in the burn's transaction, in proportion to how much of what it bought there was burned. A wallet can buy more than it burns, so the whole spend would overstate the burn. A burn with no purchase in the same transaction gets no price.

**First funding.** The oldest transaction in which SOL arrives in the address itself. Rent that someone else pays into a token account of the address does not count: a stranger sending a token pays that, and the address cannot spend it. Reaching the oldest transaction means reading the whole signature list, so the trace gives up and says so past a fixed number of pages.

**Names for addresses.** Built-in labels cover publicly documented programs and three mints. `npm run test:live -- registry` checks each one against mainnet and, once it exists, the mint, decimals, token program and symbol of Agate's own token. A label says what an address is, never who controls a wallet.

**Look-alike addresses.** A shortened address shows only its ends. When two addresses in one view agree at both ends, Agate lengthens their short forms and says that the characters match. It says nothing about why.

**No database for lookups.** There is an in-memory cache per server process and cache headers for the CDN. Nothing about a visitor is stored on the server beyond a per-connection request counter that lives for a minute. The one thing that is kept is the ranking of the game, for players who enter it.

**Provider errors stay in the log.** A provider's own error text can contain a key or an internal address. The visitor gets a message written for them.

**A token's network is built from its transfers.** A line exists because at least one finalized transfer of the token went from one owner to the other in the loaded transactions. Burned tokens return to the core and minted ones leave it. An account only a program can sign for stands on the inner band and is never counted as one holder: a pool, a vault or a bonding curve holds tokens for many people.

**Bought and sold mean swaps an address signed itself.** What a swap left an address with is counted per transaction. A purchase made through a relayer that signs for the buyer is not in the lists of buyers and sellers, and the lists are worded that way.

**Balances are read for the token accounts the transfers name.** That takes one request for up to 100 accounts, the ones that moved the most first. A wallet can keep the same token in an account that took no part in the loaded transfers. That account is not read, and the interface says so.

**Finding: a closed token account is empty, not unread.** A node answers nothing for an account that no longer exists. Treating that as "not read" left every seller who had closed the account without a balance. An account the node knows nothing about now counts as holding zero.

**The creation block is read from the oldest transactions of the bonding curve.** pump.fun mints a token's supply into an account it derives from the mint, so that account's oldest transactions are the creation and the first purchases. A node lists an account's transactions newest first, which means reading the list to its end. That is bounded: past the budget the page says that the block could not be found, and a first block with more transactions than Agate reads is marked as possibly incomplete. Amounts are the change of an owner's balance over the block.

**A launchpad is found from the mint, not from a list.** One request asks for every account a launch of the mint could have: the curve of pump.fun, the pools of Raydium LaunchLab for SOL and the dollar coins, and bond.rip's own account of the launch. That last one names the curve, which matters because bond.rip launches at Raydium or at Meteora, against any quote token, and the mint alone does not give that address. On 25 December 2026 bond.rip had 80 launches. The account named a curve Agate can read for all of them, 68 at Raydium and 12 at Meteora. The place of the two fields in the account was found by comparing those 80, and an account that starts differently or names another mint is not read.

**Finding: a shared account is not a holder.** pump.fun keeps the unsold supply in the curve's own account. Raydium LaunchLab and Meteora sign for all their curves with one address. Counted like a buyer, that address would have bought most of every token in its first block. It is left out of the creation block, and it now has a name wherever it appears.

**bond.rip pays all creators from one account.** Its collector receives the fees of every token and sends each creator their part in the same transaction. Agate names the collector as the source of a claim and says that it does not show which token the claim was for.

**Trending comes from GeckoTerminal, read once for everyone.** Its public interface needs no key. The server reads the list at most once in five minutes however many visitors ask, the last list covers for a failing source for at most an hour, and after that the page shows no figures. Every field is checked before it is shown, and names are treated as untrusted text. GeckoTerminal ranks pools, so a token appears once, with the figures of its best-ranked pool, and wrapped SOL and the dollar coins are left out.

**Finding: the keyless market interface carries a preview, not a launch.** GeckoTerminal is run by CoinGecko, whose documentation and API terms were read on 23 December 2026. Without a key the interface allows about five calls a minute for each sending address. That limit varies with the load on its servers, can change without notice and is shared by everyone who sends from the same address, as the customers of one host do. CoinGecko says the keyless interface is not meant for production. A reading of the list takes one to three calls, and in each server process the next reading is five minutes away after one that worked and thirty seconds after one that failed. The list alone stays far below the limit. With price histories it no longer does, which is why every call is counted, see below. A public launch needs a CoinGecko key that the server sends. Since 29 December 2026 a copy takes one as `COINGECKO_API_KEY` and then asks CoinGecko, which serves the same data in the same shape under `/onchain`. The path with a key was checked against CoinGecko's documentation and made-up answers, not yet against the live interface, because no key was at hand.

**A free key helps out, it does not take over.** A free key allows 10,000 calls in a month, about 320 a day. The trending list alone can take three every five minutes, which is up to 864 a day in one server process, so a key that answers everything would be used up within two weeks, and prices would then be gone until the next month. Since 30 December 2026 the open interface is asked first, up to its five calls a minute, and the key is asked when those are used up or the source turns the server away. When the key's month is over, Agate is where it was without one. A paid key has room for everything and is asked alone. `src/lib/market/ways.ts` holds the order and one count for each way.

**The market source's terms shape three things.** The credit stands directly under the list in one of the wordings the source's attribution guide accepts, "Source: GeckoTerminal", linked to its main address. The copy the server keeps is at most five minutes old while the source answers and never older than an hour, where the terms ask for a refresh within a day. And no answer of the source is kept in the repository, because the terms allow such a cache and no other stored copy: the tests read made-up answers in the same shape, `tests/fixtures/market/trending-sample.json` for the list and the ones built in `tests/support/market-answers.ts` for pools and candles.

**A token's price is one pool's.** A token trades at a slightly different price in every pool. The price section shows the pool the source lists first for the token, or the pool the token's row on the trending list is taken from, so that the row and the chart agree. Agate does not average pools: an average would be a price nobody traded at. Trades in the other pools are not in the picture, and the documentation says so.

**The period follows the age of the pool.** A week of hourly candles says nothing about a pool that opened this morning. A pool younger than eight hours is read in candles of five minutes, one younger than two days in candles of a quarter of an hour, every other pool hour by hour over seven days. It is one request either way. The source answers with the last candles it has, however old, so candles that began before the period are not shown.

**A reader can choose another period.** The age of the pool still decides what a history opens with. Above the chart stand the shorter periods and, for a pool at least a week old, 90 days in daily candles. A period is offered once the pool has outlived the one before it. Any longer one would draw the same trades again in coarser steps. Each period costs one call and is read only when somebody chooses it, so the choice costs the source nothing until it is used. The history before stays up while the next is read.

**The change is Agate's arithmetic.** The source's candles carry no change over a period. The figure above the chart is worked out from the first open shown to the last close.

**Every call to the market source is counted in one place.** At first the list and the price histories counted apart: three calls a minute for prices, and up to three more in the minute the list was read. That made six possible where the source allows about five. `src/lib/market/source.ts` now puts both readers behind one count of five in any minute. Price histories take three at most, which leaves room for the list's first page in any minute the list has not used itself. A page that finds the minute used up is not sent, and the list shows the pages it could read. When the source answers that it is asked too often, nothing goes out for a minute, whichever request was told so. A test sends random visits to both readers and looks for a sixth call. The count belongs to one server process. Behind one address several processes can still reach the source's limit, and only a key changes that.

**A price history is read late, and waiting is shown.** Most visits to a token page are for the network. The history is asked for when its section comes near the screen, so the few calls go to readers who look at the chart. The section holds the chart's height while it reads, so the page does not jump. When the minute is used up, the section counts down the seconds the server named and asks again by itself, three times at most, and then leaves a button. The helper the pages ask the API with repeats a busy request twice by itself, unseen. Here that would have hidden a wait of up to a minute behind a frame that says nothing, so this section asks without repeats and shows the wait.

## Interface

**The pages show results, the documentation explains the method.** Someone who opens a token wants to know who holds it and who trades it. How the figures were read is one press away under Docs. A view says one short sentence when something is missing from it, and keeps the sentence that a line is no evidence of common ownership.

**A dark ground with large tiles in the colours of the stone.** A headline with a short text beside it, tiles of different sizes with one large number each, sections at the side and a search on top inside the product. The colours are Agate's own stone, and so are the emblem, the pictures and the copy.

**Grey with brown.** The stone is grey with brown veins. The profile, the link preview and the pages follow the same picture, so they look like one thing.

**Geist, for everything.** The new layout lives from large, tight headlines, and Geist holds them at weight 600. It is open under the SIL Open Font License and served from this site, so every device shows the same letters. Addresses keep digits of one width and no ligatures.

**The git history is on the home page.** It shows how much is being built. `npm run build-log` reads the commits and counts the tests, and writes a file without names or addresses. Nothing in it is typed by hand, and quiet days stay in the chart. The site is deployed by hand, so that file alone fell behind the repository with every push. Since 29 December 2026 the server asks GitHub what came after the newest commit in the file, at most once in ten minutes for everyone, and adds it. An answer that is incomplete or does not continue the file is refused. Then the page shows the last good numbers, in the end the file's, and the day they are of. The number of tests cannot be read from GitHub, so it stays the recorded one and names its day when that is an earlier one.

**What an address holds comes first.** Every address on a token's picture shows its share of the supply, and its mark is as large as that share. A share too small for two decimals is shown as an amount. In a full row of holders every other share stands on the outer side, so that all of them have room. Where that is not enough, a share stands at the end of a short line, and the labels are set again with whoever was left out choosing first (`settle` in `src/lib/token/labels.ts`). A picture with many trading addresses draws fewer owners, from 40 down to 20, or from 8 down to 5 on a phone. The list has all that were read. A balance that was not read is not guessed: then the address leads and the label says what it moved. The home page shows the same with a made-up token, and the sentence above it says that the percentages are made up too.

**Every network is drawn on a cut stone.** The address in question is the crystal in the middle. For a token, pools and programs stand inside and wallets at the rim; for a wallet, senders stand on the left of the rim and receivers on the right. The stone is as large as its addresses need and grows when more arrive. Lines run mostly over its dark inside, where green and red can be told apart, and carry a dark edge where they cross the bright bands.

**A bought token is green, a sold one red.** The colour comes from the address's own swap, read from the chain, so it is an observation and not a rating. Transfers that were no trade stay pale. The words Bought and Sold stand in the list and in the label, so the colour is never the only sign.

**New transactions are looked for, not pushed.** A socket to a provider would need a key in the browser or a server that holds connections open. The page asks for the newest twelve transactions every 20 seconds instead, only while the network is on screen and the tab is in front. On a very busy token more happens in 20 seconds than that covers. The page then reads up to two pages further back, and says so when a gap remains. What the first page brought is shown before that. The newest page is also the one answer no cache may hand out past its time: with the usual rule every look would have been given the answer of the look before.

**One emblem.** An agate slice with concentric bands, the same on every surface. The name next to it is stored as an outline of Inter, so brand files render the same on any machine. `npm run brand` builds every file in `public/brand` and the app icons, and a test fails if a file is missing, has the wrong size, or if the brand page prints a colour the site does not use.

**The link preview is a JPEG.** The grain that keeps the long gradients smooth compresses badly as PNG; the JPEG is a fraction of the size at a quality where no difference is visible.

**The home page figure is an illustration until Agate has wallets of its own.** It contains no addresses, no amounts and no signatures, and says so next to it. Once the token exists, the same figure draws a recorded reading.

**Node positions do not move.** When a branch opens, nodes already on screen keep their place and the new ones are fitted around them. The layout's memory is React state, not a ref, so a render can never see a half-updated layout.

**The camera has two modes.** While the reader has not placed the view, the explorer shows everything if labels stay readable at that size, otherwise the focus with its ring. Once the reader has panned, zoomed or followed a branch, the view is theirs: new pages of history never take it away, and opening a branch moves it only as far as needed to show the new nodes, never zooming in. Air around the network is given up before label detail. Only the fit button and the `0` key show everything however small.

**Labels.** Their width follows the canvas width. A name that does not fit keeps both ends with an ellipsis in the middle, so three wallets of one project do not shorten to the same text. A short address loses a character at each end before it loses its tail.

**The canvas sleeps.** The explorer's frame loop requests a frame only while something moves. It stops when the canvas leaves the view or the tab is hidden, and with reduced motion it draws once per change.

**Fallbacks hold the height.** Pages that read their address inside `<Suspense>` show an empty block of the page's minimum height for the moment before the content arrives, so the footer does not jump.

**A token is drawn as one cut stone.** Three bands follow the outline of the stone: program accounts nearest the core, then the owners of the largest accounts, then every other address that moved the token. Each program account gets a part of the stone wide enough for the addresses that traded with it, so most lines run outwards and stay short. A line leaves its outer end straight towards the core and then runs along the band of its inner end, so the lines into one address gather into a stem instead of crossing each other, and no line passes over the core.

**A label is not dropped while a place is free.** A label stands on the far side of its address, seen from the token. When that place is taken it tries a short list of others before it gives up, and it goes between an address and the token only on a map with few addresses. The label of a program account stands on a plate, because its lines meet where its name is.

**The camera's arithmetic is a module of its own.** How large a map is drawn in its frame decides whether labels carry their second line. `src/lib/token/camera.ts` holds that rule with tests, so the home page can ask it before it draws.

**The home page's first figure is a token's network that cannot be moved.** It is the explorer's own canvas drawing a made-up token, with zoom, drag and pinch switched off, so scrolling past it moves the page and never the picture. It draws one of two sets of addresses by the width it is given: in a narrow frame the larger set would lose the second lines that tell its holders apart.

**The price chart is Agate's own drawing.** A price chart was wanted on the token page, of the kind traders know from TradingView. An embedded widget would load scripts and a frame from another company's servers on every token page. The Content-Security-Policy forbids that and the privacy page rules it out, and a widget brings its own colours and its own data. So the page draws the candles itself from the market source's history, in ink: a hollow candle closed at or above its open, a filled one below it, and nothing is green, because the figures are a third party's. There are no indicators and no drawing tools. If those are wanted, a charting library served from Agate's own server and fed with Agate's own data is the way that keeps both promises.

**One candle is always under the cursor.** The row above the chart shows the figures of one candle: the newest until the reader moves. A pointer picks the candle under it and hands back to the newest on leaving, a finger leaves the cursor where it tapped, and the arrow keys, Home, End and the page keys step through the candles. The chart is a slider to a screen reader, which reads the candle in a sentence. The same candles are a table one press away, so no figure exists only as a drawing.

**The chart's arithmetic has no browser in it.** Where a candle sits, what the axes write, which axis labels make way for the cursor's and how candles are joined for a narrow screen is worked out in `src/lib/market/chart.ts` and tested against random histories and sizes. The component draws what it is given. How pointer, keys, arrival and reduced motion behave in a browser was checked with scripts that are not in the repository.

**Candles grow in once.** When the chart is first looked at, its candles appear from the oldest to the newest within about a second and a half. That is the one motion the section has, it explains the direction of time, and it does not run again when the reader switches to the table and back. With reduced motion the candles are there at once.

**Fields are 16 pixels on touch screens.** A phone zooms into the page when a field with smaller text takes focus, and stays zoomed in afterwards.

## The game

**A player types a payout address and connects no wallet.** A wallet connection was wanted so that prizes could be sent. It would only prove that the address belongs to the player, which a prize does not need, and it would end the promise that Agate never asks for one, on which people tell the real site from a copy. A pasted address does the same job.

**No accounts and no passwords.** The first run that is handed in creates a player: the server makes a random key, the browser keeps it, and the database knows its fingerprint. Whoever has the key can change or delete the entry. Losing the browser's data loses the entry, which is said on the page.

**The server counts, not the browser.** The browser hands in which mark was hit how many milliseconds late. The server works out the points with the same code and refuses runs that cannot have been played: too soon after the ticket, handed in twice, or more even than hands are. It cannot tell a careful program from a person, so the hits of every best run are kept for someone to look at.

**The total counts every song once.** Playing one song a hundred times does not lead the ranking. Every song has one ranking for all levels.

**A harder level pays more.** Easy pays up to 250,000 points, Normal 500,000, Hard 750,000 and Expert 1,000,000. The song gets faster, long notes are hit twice, and a hit may be less far off. Hard and Expert open once the level before is cleared with 60 percent of its points. The browser keeps that, not the server: whoever skips a level gains nothing by it, because only the hits of the run count.

**A contest is a row of rounds of 48 hours.** Each starts from zero, so that a newcomer can win and one perfect run does not hold first place forever. The prize of a round is fixed when it begins, even if the next one is worth more or less. It is set in the database and not in the code, so a contest starts and ends without a release. Someone looks at the runs before a prize is sent.

**The ranking lives in Redis, asked over HTTPS.** It needs sorted lists and a few names, and a request from the server is all it takes, without a driver or an open connection. Without a database the game still works, and the page says that this copy keeps no ranking.

**The songs are Agate's own or older than anyone's rights to them, and nothing is a recording.** Current hits were wanted. Playing one again from its notes still needs a licence from its publisher, so there are three tracks written for the game instead, and six melodies from 1808 to 1875. All are played by sounds the browser makes itself.

**The stone of the game is two pictures.** A rough outside and the cut layers under it, about 480 KB together, loaded on that page only. Drawing the rough surface in the browser would keep every visitor's device busy to arrive at the same picture.

**Only a whole match is the real $AGATE.** The check compares text in the browser and asks no server. A link that names the real address beside another one gets no yes, and a yes for a link says that it speaks for the address and not for the site: a false site can put the real address in its own link.

## Security and privacy

**The Content-Security-Policy has no nonces.** Pages are prerendered, so there is no request in which a nonce could be made. The policy allows this origin only and inline scripts, which the framework needs for hydration. No analytics, no third-party hosts.

**Oblivious HTTP, not a scheme of our own.** The standard fits exactly: one server that knows the sender, another that knows the content. Its envelope and its algorithms are taken as they are. P-256 was chosen over X25519 because older browsers have it built in as well, so the page brings no cryptography of its own.

**A copy without a partner says that it is one.** Splitting a lookup takes a second server that somebody else can be asked to run. Until there is one, a public copy can answer by itself, but only when it was built to, and then every page that speaks of privacy says what that copy really does. A promise that depends on a setting has to change with it.

**What is looked up stands behind the `#`.** Sealing the question is worth nothing while the page's own address names the wallet. A browser never sends the part behind the `#`, so the server is asked for the same page every time. The price is that such a page cannot be prepared on the server and that a link preview cannot name the wallet.

**The partner counts by kind of question, Agate by connection.** Neither can do the other's part: the partner is not told who asks, and Agate cannot see what is asked. A question that costs a provider a lot, such as the largest accounts of a token, has a lower ceiling for everybody together.

**Sizes come in steps.** An answer about a busy wallet is longer than one about an empty one, and the length of an encrypted message is not hidden. Everything is therefore filled up to the next of a few sizes.

**Referrer policy `same-origin`.** Other sites are not told which page of Agate a link was followed from.

**Browser storage is four keys.** `agate.recent`, `agate.watchlist`, `agate.storage` and, for the game, `agate.play`. A key exists only while it holds something, so a browser that has saved nothing holds nothing from Agate. The storage page lists exactly these and can clear them.

**Legal pages are drafts and say so.** They describe what the software actually does. Operator, address, contact, applicable law and a lawyer's review are open and listed on the pages. No company, address or contact was invented.

**A copy stays out of search engines until it is switched on.** Every answer carries `X-Robots-Tag: noindex, nofollow` unless `AGATE_ALLOW_INDEXING` is `1`. A preview with draft legal texts is for the people who were given its address; the launched site sets the variable. No robots.txt forbids crawling, because a crawler that may not fetch a page never gets to see the header.

## Process

**The host runs the Node.js line the checks ran on.** `engines.node` in `package.json` is `22.x`. A host that would otherwise pick its own default then builds and serves on the line the tests and browser checks were run with.

**A fresh clone has to pass.** A clone has no generated route types until its first build, and the type check failed there. `npm run typecheck` now generates them first. `.github/workflows/checks.yml` runs the type check, the lint, the tests, a production build and both bundles of the partner on every push to `main` and on every pull request, with both actions pinned to the commit of a release. No step needs a key, and the build reads nothing from the chain: the only connection it makes is the framework's own question to the package registry about security advisories.
