<p align="center">
  <img src="web/logo.svg" alt="Nestegg logo: a speckled blue egg with a Z on it, in a nest" width="150">
</p>

<h1 align="center">Nestegg</h1>

<p align="center"><strong>Get paid on BNB Chain, as always. A part of every pay turns into shielded ZEC, by itself.</strong></p>

<p align="center">
  <a href="https://github.com/sontrh/nestegg/actions/workflows/ci.yml"><img src="https://github.com/sontrh/nestegg/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
</p>

<p align="center">
  <img src="docs/story.jpg" alt="How it works, in four pictures. 1: Pay arrives on BNB Chain, as always. 2: Most of it goes home, a part stays: the egg. 3: It hatches into ZEC, in your shielded wallet. 4: From there on nobody can count your savings." width="860">
</p>

Nestegg gives you an address for your pay. Whoever pays you sends USDT there, and for them nothing changes. Most of it goes on to your own wallet at once. The rest, say a tenth, is swapped into native ZEC and lands in your own shielded Zcash wallet. Nobody keeps it for you, and from there on nobody can count it.

**[It runs on BNB Chain, with real money](#deployment).** 20 USDT of pay came in, and less than two minutes later 0.01169428 ZEC were in a shielded wallet. The next pay was split and swapped by itself.

**[Practice in your browser](https://sontrh.github.io/nestegg/#/practice)**: the real contracts, with live offers. No wallet and no money needed. It takes two minutes, and there is a fox.

**[Watch the film](https://youtu.be/zzXypijYbqM)** (1:52).

An entry for the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Shielded Labs × NoirWallet track.

## Contents

- [The problem](#the-problem)
- [How it works](#how-it-works)
- [How a nest tells a good offer from a bad one](#how-a-nest-tells-a-good-offer-from-a-bad-one)
- [Who can see what](#who-can-see-what)
- [Spending from the savings, with NoirWallet](#spending-from-the-savings-with-noirwallet)
- [What it costs](#what-it-costs)
- [When something goes wrong](#when-something-goes-wrong)
- [Try it](#try-it)
- [Build on it](#build-on-it)
- [Tests](#tests)
- [Limits](#limits)
- [Prior art](#prior-art)
- [Deployment](#deployment)
- [Layout](#layout)
- [License](#license)

## The problem

More and more people are paid in stablecoins, and more and more of that on BNB Chain: its share of what businesses pay out [grew from 21% to 33%](https://research.glassnode.com/nowpayments-glassnode-state-of-crypto-payouts/) in the year to September 2026.

But an address is an open bank statement. Your client sees what others pay you. The client you bargain with next week sees what you have saved, and so does a thief.

Zcash's shielded pool hides balances, and there are good ways into it from BNB Chain. All of them are done by hand: ask for a quote, send, wait, on every payday. That is a chore, and chores get skipped. Savings plans have known this for long: what works is a part of the pay that never reaches your pocket.

**For BNB Chain** this means that people can go on being paid there without showing what they own. **For Zcash** it means ZEC that is bought every month and stays in the shielded pool, by people who never have to learn what a bridge is.

## How it works

```
whoever pays you   --USDT------------>  your nest       an ordinary address on BNB Chain
anyone             --split----------->  your nest  -->  your wallet: your part, at once
                                                        the rest stays in the nest: the egg
anyone             --hatch(offer)---->  your nest  -->  1Click: the egg, to an address for this one swap
1Click             --native ZEC------>  your shielded Zcash address, two or three minutes later
```

1. **Make a nest.** Three answers: your shielded Zcash address, how much of every pay to put aside, and your wallet on BNB Chain. The address of the nest follows from them, so the page works it out by itself and checks it against the contract.
2. **Pay arrives**, as a plain transfer of USDT. Anybody can have the nest split it.
3. **The egg hatches.** From 5 USDT on, anybody can bring the nest an offer of [1Click](https://docs.near-intents.org), the swap service of NEAR Intents. The nest checks it and pays.
4. **It is yours.** The ZEC is in your own wallet. Keep it, spend it on Zcash, or pay somebody on BNB Chain with it.

Nobody runs it. There is no owner, no fee, no pause and no upgrade. Whoever splits or hatches cannot send the money elsewhere, so it does not matter who does it. The most that a helper can keep is 2.5% of an egg, and only if nobody comes with a better offer for fifty minutes. [One small program](bot/keep.mjs) looks after all nests, anybody can run it, and you can always do it yourself.

You can change the share, both addresses and the reader of offers at any time, and take the egg out as USDT. The nest keeps its address, so whoever pays you never has to hear of it.

## How a nest tells a good offer from a bad one

Anybody may bring an offer, so the contract has to find out by itself whether it is any good. It asks no oracle and no server of ours.

1Click signs every quote: the text of the quote, with ed25519. [`OneClick.sol`](src/OneClick.sol) does not take that text apart. It **writes the text itself**, with the Zcash address and the wallet of the nest in it, and looks whether the signature fits. A quote for somebody else's address, with other terms, or with one digit changed, does not.

| The nest wants | because |
|---|---|
| 1Click's signature over exactly these terms: ZEC to your Zcash address, refunds to your wallet, at most 1% slippage | nobody can send your savings elsewhere |
| 99.5% of the market price before Zcash's network fee, and half a percent less every ten minutes, down to 97% | the best offer comes first. An offer with a hidden fee in it comes too late |
| 90% after that fee | a small egg is not eaten by it |
| an offer less than 20 minutes old, with a refund within a day | prices move |
| nearly the whole egg, once a day, and at most 1,000 USDT | nobody hatches it crumb by crumb. If 1Click's key is stolen one day, a thief gets no more than this before you can react |
| an address that no nest has paid to before | an offer is good once |

These rules bind strangers. The owner has to bring a real and fresh offer for their own addresses, too, but may hatch any part of the egg, at any time and price.

## Who can see what

| | Sees | Cannot tell |
|---|---|---|
| Whoever pays you, and everybody else | the nest, what arrives, the part you put aside, the Zcash address it goes to, and how much ZEC lands there each time | what you have by now, what you spend, and on whom |
| 1Click | the same, and the internet address of whoever asks for an offer. For a nest that is a helper, not you | the same |
| The node that the page reads from | the internet address of whoever looks at which nest | the same |
| Whoever has your viewing key | everything | nothing. Give it to nobody but, say, your accountant |

So **it hides your savings, not your income**. Three things to know:

- **What lands in the pool is public.** NEAR's bridge pays into the shielded pool with an [outgoing viewing key of zeros](https://github.com/Near-One/btc-bridge/blob/66d239120981ba58ae92f73dc6860e0369b4ad28/contracts/satoshi-bridge/src/zcash_utils/orchard_policy.rs), so that its contract can check the payout. That lets anybody read the address and the amount. What the money does after that, nobody can read.
- **Use a Zcash address for the nest that you use nowhere else.** Everybody can see that the nest pays to it.
- **Amounts talk.** If 0.0612 ZEC goes in and 0.0612 ZEC comes out a day later, that is a good guess.

## Spending from the savings, with NoirWallet

[The other half](https://sontrh.github.io/nestegg/#/spend) pays anybody on BNB Chain in USDT, out of shielded ZEC. The page asks 1Click for an offer the other way round, and [NoirWallet](https://zknoir.com) sends the ZEC straight from the shielded pool, through its [Zcash Wallet Adapter](https://github.com/NoirWallet/zcash-wallet-adapter). Any other Zcash wallet can scan the code.

Type what they shall get, or what you want to send, and the page works out the other, with every fee in it. They get exactly that much, never less. Then you can watch the money go: out of your wallet, through Zcash, through the swap, to them. If you close the page on the way, it finds the payment again when you come back in the same tab.

There is a trap in this, and the page keeps you out of it. Each payment that leaves Zcash through the bridge carries an address for refunds, and **that address is written down in public**, [on NEAR](https://github.com/Near-One/btc-bridge/blob/66d239120981ba58ae92f73dc6860e0369b4ad28/contracts/satoshi-bridge/src/deposit_msg.rs). A wallet gives a site the same address each time. If that is the one your nest pays to, everybody can tell whose payment it is, and what they earn. So the page:

- refuses a refund address that any nest pays to, even if it is written in another way: a unified address is a bundle, and the page compares what is inside;
- refuses one that you gave with an earlier payment;
- says where your wallet makes a new one.

NoirWallet works for both halves: it is a wallet for BNB Chain, too.

## What it costs

| Egg | What it is worth when it lands, after all fees |
|---|---|
| 5 USDT | 94.3% |
| 10 USDT | 96.9% |
| 20 USDT | 98.2% |
| 100 USDT | 99.2% |
| 1,000 USDT | 99.5% |

Live offers of 26 December 2026. Most of what is missing from a small egg is a fixed fee of 0.00032 ZEC for the payout on Zcash, so there is no point in hatching often.

On BNB Chain, making a nest costs up to 475,000 gas, splitting 60,000 to 115,000 and hatching 620,000, of which 250,000 are the signature. At 0.05 gwei each of these is a cent or two.

## When something goes wrong

| If this happens | then |
|---|---|
| Somebody brings a bad offer | the nest refuses it, and says why |
| The swap fails | 1Click sends the USDT back to your wallet |
| Nobody looks after your nest | hatch the egg yourself, or take it out |
| 1Click is gone, or changes its key | the eggs stay in the nest. Take them out, or point the nest to another reader of offers |
| 1Click takes the money and sends nothing | you lose that one egg. It holds each for the two or three minutes of its swap, and strangers can hatch 1,000 USDT a day at most |
| Somebody sends BNB or another token to the nest | anybody can have it sent on to your wallet |
| The site is gone | the contracts do not need it |

## Try it

- **[Practice](https://sontrh.github.io/nestegg/#/practice)**. The page runs the contracts of `src/` in an EVM of its own, and asks 1Click for real offers while you play. A fox tries six ways to get at your egg: with offers for its own address, with a hidden fee, with numbers painted over. The money is play money, and 1Click never gets any.
- **[On BNB Testnet](https://sontrh.github.io/nestegg/?testnet#/make)**, with a wallet and a little test BNB. The same contracts and the same site, play dollars that the page gives you, and real offers of 1Click's. 1Click itself does not know the test network, so no ZEC arrives: the story ends when the egg leaves the nest.
- **[With real money](https://sontrh.github.io/nestegg/#/make)**, on BNB Chain. It has not been audited, so start small. [This is what happened](#deployment) to the first 30 USDT. During the hackathon a helper of ours looks at the nests on BNB Chain every half minute, so pays are split and eggs hatch there by themselves.

To run all of it on your own machine:

```sh
git clone --recursive https://github.com/sontrh/nestegg && cd nestegg
npm ci && forge build && npm run build   # the site is in dist/
npx playwright-core install chromium
npm run e2e                              # on a copy of BNB Chain, with live offers and no money
```

### Look after nests

```sh
KEY_FILE=~/keeper.key node bot/keep.mjs             # --testnet for the nests over there
```

It needs a little BNB for gas and holds nobody's money. The falling price leaves room for a small fee of your own in the offers you bring, if you want to live on it: whoever asks for less gets there first.

## Build on it

**Offer savings in a wallet or a payroll tool.** One call makes a nest, and splits what has arrived:

```solidity
Nest nest = nests.split(owner, share, zcashAddress); // 1000 is 10%
```

`nestAddress()` in [`js/nest.js`](js/nest.js) works out its address without a node, and [`js/zec.js`](js/zec.js) tells whether a Zcash address can receive the money.

**Pay for a swap out of any contract.** `OneClick` tells you what 1Click has signed for exactly these two addresses, or reverts:

```solidity
Terms memory terms = reader.read(offer, zcashAddress, refundTo);
require(terms.amountIn == amount && terms.price > 9900);
token.safeTransfer(terms.deposit, amount);
```

`encode()` in [`js/oneclick.js`](js/oneclick.js) turns an answer of 1Click's into `offer`.

**Check an ed25519 signature.** [`Ed25519.sol`](src/lib/Ed25519.sol) stands alone: RFC 8032, strict, 250,000 gas, MIT. NEAR, Solana and Stellar sign this way.

**Take shielded ZEC with NoirWallet.** [`web/noir.js`](web/noir.js) is all it takes: 26 lines.

## Tests

```sh
forge test     # the contracts
npm test       # the JavaScript, after forge build
npm run e2e    # everything together
```

- **The contracts**, 44 tests. Real offers of 1Click's, recorded once and never used, each field changed in turn. [Wycheproof](https://github.com/C2SP/wycheproof), a collection made to break signature checks, and a hundred signatures by OpenSSL. Three tests play payers, strangers and an owner at random, and check that every dollar is where it belongs, that strangers are never faster than they may be, and that an honest helper can always come through.
- **The JavaScript**, 6 tests, with the test vectors of Zcash's own specification.
- **End to end**, on a copy of BNB Chain with the real USDT contract and live offers: the helper from the first pay to the hatched egg, the practice, and the whole site from an empty form to a payment through a stand-in for NoirWallet. The other wallet in it treats the page as MetaMask does.
- **Do the tests notice?** The contracts were broken on purpose in 79 ways, one at a time: an unchecked signature, a price that falls too fast, a home that is ignored. At first nine went unnoticed, and each of them now has a test.

## Limits

- **It has not been audited.** Start small.
- **1Click is trusted for one egg at a time.** It holds the USDT for the two or three minutes of a swap, and the market price that a nest goes by is the one in its signed quote. It also screens payments, and can delay or refuse one. An [independent review](https://ethbeat.org/privacy/projects/zcash-near-intents) of the same service on Ethereum lists who could do what.
- **USDT is what Tether says it is.** It can freeze an address, a nest like any other.
- **ZEC moves.** This is a way to save out of sight, not a way to earn. Its price can fall.
- **An address that is public today can be read by a quantum computer one day.** It could work out from the address of a nest what the wallet behind it was paid. Wallets [are working on](https://decrypt.co/381257/zcash-developer-zakura-proposes-fix-to-stop-quantum-computers-linking-shielded-swaps) addresses for one use against that. A nest pays to one address until you change it.
- **A refund is public.** If a swap fails, the USDT comes back to your wallet on BNB Chain.
- **USDT on BNB Chain only**, for now.

## Prior art

- Cash App lets people in the United States have [1% to 100% of a paycheck](https://cash.app/help/3114-paid-in-bitcoin) turned into bitcoin. A nest does this without a bank, and the savings are private.
- Wallets such as [Zodl](https://zodl.com) and [Vizor](https://vizor.cash) swap into shielded ZEC through the same service, by hand.
- [Persistent addresses](https://docs.intents.aurora.dev/intents-deposits/persistent-addresses) of Aurora swap whatever arrives. Their server decides, and all of the money goes one way. A nest is a contract of yours: it splits, it checks each offer, and you can take the money back out.

Nestegg was made for this hackathon, in December 2026.

## Deployment

| | BNB Chain | BNB Testnet |
|---|---|---|
| `Nests` | [`0xbb60…7209`](https://bscscan.com/address/0xbb601961e71dee0a1d95234a455aee32b9ac7209) | [`0x16e4…a4ef`](https://testnet.bscscan.com/address/0x16e4523075a458cb8bb5460604d1e5827638a4ef) |
| `OneClick` | [`0x57ee…305c`](https://bscscan.com/address/0x57ee2cb78e0cb5a24344466255f406ac9516305c) | [`0x49e2…96a5`](https://testnet.bscscan.com/address/0x49e2771d2d0ca3817fe3135b4cbfdc17a13896a5) |
| USDT | [Tether's](https://bscscan.com/address/0x55d398326f99059fF775485246999027B3197955) | [play money](https://testnet.bscscan.com/address/0x5a001c120277be0bd742f5eacacee3d85b18339d) |

With real money, on 29 December 2026, from the site. Payer and owner were the same wallet of ours. From the pay to the ZEC it took less than two minutes:

| | |
|---|---|
| A nest that puts half of every pay aside | [`0x4300…14b1`](https://bscscan.com/tx/0x4300908abdd6816419e3dfd65014034ea10af20271fa0397c2f27803cba114b1) |
| A pay of 20 USDT arrives, an ordinary transfer | [`0x7102…bf7f`](https://bscscan.com/tx/0x710249e1b8c85a8694669db0dab52f03a52f18c9f782dcbf4cbb763681a1bf7f) |
| It is split: 10 USDT go on to the owner's wallet, 10 stay as the egg | [`0xbe88…5051`](https://bscscan.com/tx/0xbe88534e4674bb8187d2524ff5f5dddd4b54333ebeeedb9b6ff91a6d84c55051) |
| The egg hatches: the nest checks 1Click's offer and pays it | [`0x12a4…e8fc`](https://bscscan.com/tx/0x12a4a255fe38884cc024d8957050428e3e0489b3db42a55ba9d6e4af6a61e8fc) |
| 0.01169428 ZEC arrive in a shielded wallet, in block 3,726,469 of Zcash | [`52ad…ba72`](https://blockchair.com/zcash/transaction/52ad52e8c62b6410ff88e810e2d3a5c3446ed17cde9827675ac16926a32dba72) |

The four transactions on BNB Chain cost 0.00006 BNB, about three cents. By 1Click's own prices the ZEC was worth 3.7% less than the 10 USDT: on so small an egg the fixed costs of a swap weigh the most.

On the same day some of that ZEC was spent, with the real [NoirWallet](https://zknoir.com) on the [Spend page](https://sontrh.github.io/nestegg/#/spend), on another wallet of ours. From the offer to the USDT it took 2 minutes and 17 seconds:

| | |
|---|---|
| 0.00619642 ZEC leave the shielded pool, in block 3,727,219 of Zcash | [`5829…5839`](https://blockchair.com/zcash/transaction/58299316c5a1687a7bb2b71bd9ca5063749f845be7ce3a2a5c9eb1d46d5b5839) |
| Exactly 5 USDT arrive on BNB Chain | [`0x8c4d…786a`](https://bscscan.com/tx/0x8c4d20ab7f902bef04335f9825c95a78516c105e7dc8babd98f2c269b4dd786a) |

That ZEC was worth 5.08 USDT. An offer has a margin of 1% in it, in case the price moves on the way. 1Click sends back what is left of the margin, but not if that is less than its fee for a refund, 0.00032 ZEC. Here it was less.

The next pay we left to the helper. After sending the 10 USDT we did nothing more:

| | |
|---|---|
| 10 USDT arrive on 29 December | [`0xd9d8…f312`](https://bscscan.com/tx/0xd9d8a55d3b1bab96abc856185345879fb9630593617bc5b0692d34e26dc2f312) |
| 20 seconds later the helper has split them: 5 USDT go on to the owner's wallet, 5 stay as the egg | [`0x1d7b…37d2`](https://bscscan.com/tx/0x1d7b8a71aabf15aba3373a425586b7d5ee8da7c5402e1a458dced8f7707437d2) |
| The next day, as soon as the nest lets strangers hatch again, the helper brings an offer at 99.44%. The nest wants 99.5%. Ten minutes later it asks for less, and the egg hatches | [`0xc9e2…54ce`](https://bscscan.com/tx/0xc9e2cda454882067a41d3eaba5b499e57729d1f65e1f4eb9bf9fa8099f0554ce) |
| 80 seconds after that, 0.00536332 ZEC arrive in the shielded wallet, in block 3,729,951 of Zcash | [`4e9d…fed0`](https://blockchair.com/zcash/transaction/4e9dac9fd2592ae70b338123a38436c87893624b6234a705077432dcb228fed0) |

The helper paid 0.000035 BNB for both, about two cents. Five USDT is the smallest egg that a stranger can hatch. The ZEC was worth 6.1% less than that, and most of the difference is the fixed fee of 0.00032 ZEC.

On BNB Testnet, on 27 December 2026, our helper found these nests by itself and looked after them:

| | |
|---|---|
| A pay of 100 play dollars was split | [`0x3349…bdfa`](https://testnet.bscscan.com/tx/0x3349d4ce5f18a1f54899e99f3dad4b24459c897217dc8afc00cbdd54eabfdbfa) |
| Two pays in a row, 200 in all, were split at once | [`0xd866…6a31`](https://testnet.bscscan.com/tx/0xd86617ab38203ffdf3449090d98b67f814b9d871ccef0d3c67cd49b7f45b6a31) |
| An egg of 33 hatched. An offer at 99.42% was too low for the nest, and ten minutes later the helper brought one that was good enough, for 0.04018729 ZEC | [`0xac4b…8044`](https://testnet.bscscan.com/tx/0xac4bac8316c6d1dd411eb4e4832e9497bb7b36534ddb5f1ee3f82bcfeeb78044) |

The offers were 1Click's own, with its real signature. It does not know the test network, so nothing was swapped.

## Layout

| | |
|---|---|
| `src/Nest.sol` | one nest: split, hatch, take, change |
| `src/Nests.sol` | makes nests, and remembers which offers were used |
| `src/OneClick.sol` | reads 1Click's signed quotes |
| `src/lib/Ed25519.sol` | the signature check |
| `js/` | offers, nests and Zcash addresses, used by the site, the helper and the tests |
| `bot/` | `keep.mjs` looks after nests, `deploy.mjs` deploys |
| `web/` | the site: no framework, no server, no tracking. `art/paint.mjs` paints its pictures |

## License

[MIT](LICENSE). `test/fixtures/wycheproof.json` is from [Project Wycheproof](https://github.com/C2SP/wycheproof) (Apache-2.0), and the Zcash addresses in the tests are [test vectors](https://github.com/zcash/zcash-test-vectors) of the Zcash developers (MIT or Apache-2.0). [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts), [viem](https://viem.sh), [noble and scure](https://paulmillr.com/noble/), [qr](https://github.com/paulmillr/qr) and [forge-std](https://github.com/foundry-rs/forge-std) are MIT, or MIT and Apache-2.0. NoirWallet's [adapter](https://github.com/NoirWallet/zcash-wallet-adapter) is theirs, and says nothing about a license. The EVM in the page is [EthereumJS](https://github.com/ethereumjs/ethereumjs-monorepo) (MPL-2.0). The fonts in `web/fonts/` are under the [SIL Open Font License](web/fonts/OFL.txt).
