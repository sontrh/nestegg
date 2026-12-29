// One payment out of the savings: the offer, and once it is paid, how far the money has come.
import { formatUnits } from "viem";
import { announce, inWords, status } from "../js/oneclick.js";
import { pay } from "./noir.js";
import { qr } from "./qr.js";
import { button, coins, copy, date, el, facts, lasted, link, short, show } from "./ui.js";

const USED = "nestegg:refunds", UNDERWAY = "nestegg:underway";
export const used = () => { try { return JSON.parse(localStorage.getItem(USED)) ?? []; } catch { return []; } };
const use = (address) => localStorage.setItem(USED, JSON.stringify([...new Set([...used(), address])]));

/** What a payment comes to, for the estimate and for the offer alike. */
export const costs = ({ zec, usdt, worth, cost }, exactly) => [
  ["They get exactly", `${usdt} USDT`], [exactly ? "You send" : "You send, about", `${exactly ?? coins(zec)} ZEC`],
  ["That is worth", `${worth.toFixed(2)} USDT`], ["So the swap costs", `${Math.max(0, cost).toFixed(2)} USDT, ${((Math.max(0, cost) / worth) * 100).toFixed(1)}%`],
];

const STOPS = ["Your wallet", "Zcash", "1Click", "Paid"];
/** Where 1Click's words put the money on that way, and about how many seconds it stays there. */
const AT = { KNOWN_DEPOSIT_TX: 1, PROCESSING: 2, SUCCESS: 3 }, STAY = [20, 75, 45];
const LOST = {
  REFUNDED: "The swap failed. Your ZEC went back to your shielded address.", FAILED: "The swap failed. Your ZEC comes back to your shielded address.",
  INCOMPLETE_DEPOSIT: "Not all of the ZEC arrived. Send the rest, or wait for the refund.",
};

/** The way of the money, with a bird that flies along it. Between two stops it slows down, as nobody knows when it gets there. */
function way() {
  const stops = STOPS.map((name) => el("li", name)), node = el(".way", { role: "progressbar", ariaLabel: "How far the payment is", ariaValueMin: 0, ariaValueMax: 3 }, el(".path", el("i")), el("img", { src: "art/bird.webp", alt: "" }), el("ol", stops));
  let at = 0, since = Date.now();
  const move = () => node.style.setProperty("--at", at === 3 ? 1 : (at + 0.85 * (1 - Math.exp((since - Date.now()) / 1000 / STAY[at]))) / 3);
  const to = (stop) => {
    if (stop !== at) [at, since] = [stop, Date.now()];
    stops.forEach((each, i) => { each.className = i < at || at === 3 ? "done" : ""; each.toggleAttribute("aria-current", i === at); });
    node.ariaValueNow = at;
    node.ariaValueText = STOPS[at];
    move();
  };
  to(0);
  return { node, to, move };
}

/** The panel of a payment, and how to stop looking after it. `on` is told when the money is on its way, and when it is over. */
export function payment({ quote, to, refund, sent, since }, on) {
  const { depositAddress, amountIn, refundFee, timeWhenInactive } = quote, zec = formatUnits(BigInt(amountIn), 8), sums = inWords(quote), { usdt } = sums;
  const trail = way(), words = el("p.big", { ariaLive: "polite" }), more = el("p.small"), offer = el("div"), head = el("h2"), panel = el("section.panel", head, offer);
  let asking, ticking, last, at = -1;

  const onZcash = () => sent && ["Your ZEC ", link(`https://zecblock.com/tx/${sent}`, "on Zcash"), ". "];
  const clock = () => { trail.move(); show(more, onZcash(), at > 0 && at < 3 && `${lasted(Date.now() - since)} so far. It takes two to ten minutes, and goes on without this page.`); };
  const keep = () => sessionStorage.setItem(UNDERWAY, JSON.stringify({ quote, to, refund, sent, since }));
  const reach = (stop) => {
    if (stop <= at) return;
    if (at < 0) {
      since ??= Date.now();
      show(panel, head, trail.node, words, more);
      show(head, `${usdt} USDT to `, el("code", short(to)));
      ticking = setInterval(clock, 1000);
    }
    at = stop;
    if (at === 1) {
      use(refund);
      keep();
      on("underway");
    }
    trail.to(at);
    show(words, ["Say yes in NoirWallet. Then it makes the proof, which takes a moment.", "Your ZEC is on its way. Zcash has to confirm it.", `Your ZEC is there. 1Click swaps it, and pays ${usdt} USDT.`, `Paid. ${short(to)} has ${usdt} USDT, ${lasted(Date.now() - since)} after you sent it.`][at]);
    clock();
  };
  const back = () => {
    clearInterval(ticking);
    at = -1;
    since = undefined;
    trail.to(0);
    show(head, `${zec} ZEC for ${usdt} USDT`);
    show(panel, head, offer);
  };
  const stop = () => { clearInterval(ticking); asking = clearInterval(asking); };
  const over = (...receipt) => {
    stop();
    sessionStorage.removeItem(UNDERWAY);
    show(more, onZcash(), receipt);
    panel.append(el(".row", button("Pay somebody else", () => on("over"))));
  };
  const look = async () => {
    const { status: now, swapDetails } = await status(depositAddress).catch(() => ({})), [there] = swapDetails?.destinationChainTxHashes ?? [];
    if (!asking || !now || now === last) return;
    last = now;
    trail.node.classList.toggle("lost", now in LOST);
    if (now in LOST) {
      reach(1);
      show(words, LOST[now]);
      if (now !== "INCOMPLETE_DEPOSIT") over();
    } else if (AT[now]) {
      for (let next = Math.max(1, at + 1); next <= AT[now]; next++) reach(next);
      if (now === "SUCCESS") over(there?.hash && ["Their USDT ", link(there.explorerUrl || `https://bscscan.com/tx/${there.hash}`, "on BNB Chain"), "."]);
    }
  };
  asking = setInterval(look, 5000);

  show(offer, facts(...costs(sums, zec)),
    el(".card", el(".qr", qr(`zcash:${depositAddress}?amount=${zec}`)), el("div", el("p", "With NoirWallet:"),
      el(".row", button(`Pay ${zec} ZEC`, async () => {
        reach(0);
        try { sent = await pay(depositAddress, zec); } catch (error) { if (at === 0) back(); throw error; }
        announce(depositAddress, sent).catch(() => {}); // 1Click would see it by itself, a little later
        reach(1);
        if (at < 3) keep(); // 1Click may have seen it first
      }, "button.main")),
      el("p", "With any other wallet, scan this, or send ", el("b", `exactly ${zec} ZEC`), " to"), el("p", el("code", depositAddress), " ", copy(depositAddress)))),
    el("p.small", `The offer is good until ${date(Date.parse(timeWhenInactive) / 1000 - 3 * 86_400)}. About 1% of the ZEC is a margin, in case the price moves on the way. What is left over comes back to you${refundFee ? `, less ${formatUnits(BigInt(refundFee), 8)} ZEC for the way` : ""}.`));
  if (since) reach(1);
  else back();
  return [panel, stop];
}

/** The payment that was on its way when this page was left. */
export function underway(on) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(UNDERWAY));
    return saved && payment(saved, on);
  } catch {}
}
