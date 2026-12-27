// One nest: what arrived, the egg, and what became of the earlier ones. And what its owner can do.
import { getAddress, isAddress, parseEther } from "viem";
import { due, LARGEST, nestAbi, offerFor, readNest, SMALLEST, tokenAbi } from "../js/nest.js";
import { announce, status } from "../js/oneclick.js";
import { trouble } from "../js/zec.js";
import { testnet } from "./network.js";
import { button, busy, clock, copy, date, el, field, link, percent, short, show, usdt, zec } from "./ui.js";
import { client, connectWallet, network, send } from "./wallet.js";

const KEY = "nestegg:nests";
export const known = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
export const remember = (nest, settings) => localStorage.setItem(KEY, JSON.stringify({ ...known(), [nest]: settings }));

export async function nestPage(root, address) {
  const input = el("input.code", { placeholder: "0x…", spellcheck: false, autocomplete: "off", value: address ?? "", "aria-label": "The address of a nest" }), page = el("div");
  const open = () => { location.hash = `#/nest/${input.value.trim()}`; };
  const list = el("div");
  const listed = () => {
    const mine = Object.entries(known());
    show(list, mine.length
      ? el("ul.eggs", mine.map(([nest, { share }]) => el("li", el("img", { src: "art/egg.webp", alt: "" }), el("p", el("a", { href: `#/nest/${nest}` }, short(nest)), ` puts ${percent(share)} aside`), copy(nest))))
      : el("p.small", "Nests that you make in this browser are listed here."));
  };
  show(root, el(".stack", el("section.panel.form", el("label", "The address of a nest", input), el(".row", button("Look", open)), list), page));
  listed();
  if (!address) return;
  if (!isAddress(address)) return show(page, el("p.trouble", "This is not an address."));
  show(page, el("section.panel", busy("Looking…")));
  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (page.querySelector("form")) later(); else look().catch(later); }, 30_000); }; // nobody wants a form to go away while they read it
  const look = async () => { await draw(page, getAddress(address), look); listed(); later(); };
  await look();
  return () => clearTimeout(timer);
}

async function draw(page, address, again) {
  if (!network.nests || !await client.getCode({ address })) {
    return show(page, el("section.panel", el("p", network.nests ? "There is no nest at this address yet." : `Nestegg is not on ${network.name} yet. The practice shows how it works.`)));
  }
  const nest = await readNest(client, address);
  if (getAddress(nest.nests) !== getAddress(network.nests)) return show(page, el("section.panel", el("p.trouble", "This is a contract, but not one of our nests.")));
  if (known()[address]) remember(address, { ...known()[address], share: nest.share }); // its owner may have changed it
  const now = Date.now() / 1000, ready = due(nest, now);
  const act = (text, go, kind) => button(text, async (node) => { await go(node); await again(); }, kind);
  const bring = async (amount) => {
    const { answer, offer, price } = await offerFor(client, nest, amount);
    const receipt = await send(address, nestAbi, "hatch", [offer]).catch((error) => { throw Object.assign(error, { price }); });
    if (!testnet) await announce(answer.quote.depositAddress, receipt.transactionHash).catch(() => {});
  };

  const egg = nest.egg === 0n ? "There is no egg." : nest.egg < SMALLEST ? `The egg holds ${usdt(nest.egg)}. It can hatch from 5 USDT on.`
    : ready ? `The egg holds ${usdt(nest.egg)}, and can hatch now.${nest.egg > LARGEST ? " Strangers can hatch 1,000 USDT a day." : ""}` : `The egg holds ${usdt(nest.egg)}. Strangers can hatch it in ${clock(nest.warm - now)}.`;
  show(page, el(".stack",
    el("section.panel", el("h2", el("code", short(address))), el(".row", copy(address)),
      el("dl.facts", fact("Arrived, all in all", usdt(nest.arrived + nest.waiting)), fact("Puts aside", percent(nest.share)), fact("The rest goes to", scan(nest.home)), fact("The savings go to", el("span", { title: nest.zec }, short(nest.zec)))),
      nest.waiting > 0n && el(".row", el("p", { style: { margin: 0 } }, `${usdt(nest.waiting)} arrived and waits to be split.`), act("Split it", () => send(address, nestAbi, "split"), "button.main")),
      testnet && el(".row", el("p", { style: { margin: 0 } }, "Nobody pays you here, so play your own client."), act("Pay in 100 play dollars", () => send(network.usdt, tokenAbi, "mint", [address, parseEther("100")]))),
      el("p", egg), ready > 0n && el(".row", act("Hatch it", () => bring(ready), "button.main"), el("small", `Anybody can. It costs whoever does it about a cent. The offer has to reach ${percent(nest.leastPrice)} of the market price, and a little less every ten minutes.`))),
    el("section.panel", el("h2", "Hatched so far"), nest.hatches.length ? el("ul.eggs", [...nest.hatches].reverse().map(hatched)) : el("p", "Nothing yet.")),
    owners(nest, address, act, bring, again)));
}

const fact = (name, what) => el("div", el("dt", name), el("dd", what));
const scan = (address) => link(`${network.explorer}/address/${address}`, short(address));

const STATES = { PENDING_DEPOSIT: "waiting for the USDT", KNOWN_DEPOSIT_TX: "saw the USDT", PROCESSING: "swapping", SUCCESS: "arrived", REFUNDED: "failed: the USDT went back to you", INCOMPLETE_DEPOSIT: "not enough USDT", FAILED: "failed" };
function hatched({ deposit, time, amountIn, amountOut }) {
  // Only when somebody wants to know: 1Click sees the internet address of whoever asks.
  const state = el("small", testnet ? "The story ends here: 1Click was not paid." : button("Ask 1Click", async () => {
    const { status: now, swapDetails } = await status(deposit), [there] = swapDetails?.destinationChainTxHashes ?? [];
    show(state, STATES[now] ?? now, there?.hash && [". ", link(there.explorerUrl || `https://zecblock.com/tx/${there.hash}`, "On Zcash")]);
  }, "button.quiet"));
  return el("li", el("img", { src: "art/bird.webp", alt: "" }), el("p", el("b", `${usdt(amountIn)} ${testnet ? "would be" : "became"} ${zec(amountOut)}`), el("br"), el("small", date(Number(time)), ", by way of ", scan(deposit))), state);
}

function owners(nest, address, act, bring, again) {
  const out = el("div");
  const open = button("I am the owner", async () => {
    if (getAddress(await connectWallet()) !== nest.owner) throw new Error(`This is not the owner's wallet. That one is ${short(nest.owner)}.`);
    const [some, someField] = field("How much of the egg, in USDT", { inputMode: "decimal", value: Number(nest.egg / 10n ** 16n) / 100 });
    /** A stranger may have hatched the egg while its owner was reading. Then the page shows what is there now. */
    const amount = async () => {
      const units = parseEther(some.value.trim()), egg = await client.readContract({ address, abi: nestAbi, functionName: "egg" }), less = egg < nest.egg;
      if (units > egg && less) await again();
      if (units <= 0n || units > egg) throw new Error(egg ? `The egg holds ${usdt(egg)}${less ? " by now" : ""}.` : less ? "The egg has hatched in the meantime." : "There is no egg.");
      return units;
    };
    const [home, homeField] = field("The rest goes to", { value: nest.home }), [share, shareField] = field("Put aside, in percent", { inputMode: "decimal", value: nest.share / 100 }), [zecAddress, zecField] = field("The savings go to", { rows: 3, value: nest.zec });
    show(out, el("form", { onsubmit: (event) => event.preventDefault() }, el("h3", "The egg"), someField, el(".row", act("Hatch it now", async () => bring(await amount()), "button.main"), act("Take it out", async () => send(address, nestAbi, "take", [await amount()]))),
      el("h3", "The settings"), homeField, shareField, zecField, el("p.small", "The address of your nest stays the same."),
      el(".row", act("Change them", async () => {
        const wrong = trouble(zecAddress.value.trim());
        if (wrong) throw new Error(wrong);
        if (!isAddress(home.value.trim())) throw new Error("The rest has to go to an address on BNB Chain.");
        const part = Math.round(Number(share.value.trim() || NaN) * 100);
        if (!(part >= 0 && part <= 10_000)) throw new Error("Put aside between 0 and 100 percent.");
        await send(address, nestAbi, "change", [getAddress(home.value.trim()), part, zecAddress.value.trim(), nest.reader]);
      }))));
  });
  show(out, open);
  return el("section.panel", el("h2", "For the owner"), out);
}
