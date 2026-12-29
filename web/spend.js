// The way back: shielded ZEC goes in, and USDT comes out at any address on BNB Chain. This needs no contract of ours.
import { isAddress, parseEther } from "viem";
import { listNests, nestAbi } from "../js/nest.js";
import { askBack, guessBack, inWords } from "../js/oneclick.js";
import { same, trouble } from "../js/zec.js";
import { known } from "./nest.js";
import { about, balance, shieldedAddress } from "./noir.js";
import { testnet } from "./network.js";
import { costs, payment, underway, used } from "./payment.js";
import { button, busy, coins, el, facts, field, reason, show, wait } from "./ui.js";
import { client, network } from "./wallet.js";

const ANOTHER = "Make a new one in your wallet. NoirWallet has it under Zcash settings, and Zodl does it whenever you open Receive. It belongs to the same balance.";

/** The bridge writes the refund address of every payment down in public, on NEAR. So it must not be one that says who pays. */
async function giveaway(address) {
  const nests = network.nests ? await listNests(client, network.nests) : [];
  const seen = await Promise.all(nests.map((nest) => client.readContract({ address: nest, abi: nestAbi, functionName: "zec" })));
  if ([...seen, ...Object.values(known()).map(({ zec }) => zec)].some((each) => same(address, each))) return `A nest pays to this address, so with it everybody could tell whose payment this is. ${ANOTHER}`;
  if (used().some((each) => same(address, each))) return `You gave this address with an earlier payment, so everybody could tell that the two belong together. ${ANOTHER}`;
}

const number = (input) => Number(input.value.trim().replace(",", ".") || NaN);
const cents = (usdt) => Math.floor(usdt * 100 + 1e-6) / 100;

export function spendPage(root) {
  const [to, toField] = field("Whom to pay: an address on BNB Chain", { placeholder: "0x…", name: "to" }), [back, backField] = field("A new shielded address of yours", { rows: 3, placeholder: "u1…", name: "back" }, "For a refund, if the swap fails. Everybody can read it, so take one that nobody has seen yet.");
  const [amount, amountField] = field("How much they get, in USDT", { inputMode: "decimal", placeholder: "20", name: "amount" }), [zec, zecField] = field("What you send, in ZEC", { inputMode: "decimal", placeholder: "0.025", name: "zec" });
  const sums = el("div", { ariaLive: "polite" }), said = el("p.small"), out = el("div"), state = { round: 0 };

  /** Either of the two amounts gives the other one. The price is 1Click's, with all fees in it. */
  const figure = async (from) => {
    const mine = ++state.round, typed = number(from), other = from === zec ? amount : zec, late = () => mine !== state.round;
    other.value = "";
    show(sums);
    if (!(typed > 0)) return;
    await wait(450); // until nobody types any more
    if (late()) return;
    show(sums, el("p.small", busy("Asking 1Click for the price…")));
    try {
      let usdt = from === zec ? cents(typed * (state.price ??= inWords((await guessBack(parseEther("10"))).quote).price)) : typed, guess;
      for (let tries = from === zec ? 2 : 1; tries--;) {
        if (!(usdt >= 1)) throw new Error("From 1 USDT on.");
        guess = inWords((await guessBack(parseEther(usdt.toFixed(6)))).quote);
        if (late()) return;
        if (from === zec && tries) usdt = cents((usdt * typed) / guess.zec);
      }
      state.price = guess.price;
      other.value = from === zec ? String(usdt) : guess.zec.toFixed(6);
      show(sums, facts(...costs(guess), state.has !== undefined && (guess.zec > state.has ? ["But you have only", `${coins(state.has)} ZEC`] : ["You keep", `${coins(state.has - guess.zec)} ZEC`])));
      purse();
    } catch (error) { if (!late()) show(sums, el("p.trouble", reason(error))); }
  };
  const purse = () => {
    if (state.has === undefined) return;
    said.textContent = `You have ${coins(state.has)} ZEC there${state.has && state.price ? `, worth ${(state.has * state.price).toFixed(2)} USDT` : ""}.${state.fresh ? ` Another ${coins(state.fresh)} ZEC has just arrived. You can spend it after three confirmations, in some minutes.` : ""}${state.has || state.fresh ? "" : " If there should be some, NoirWallet is still reading the chain. Keep the browser open, and look again in some minutes."}`;
  };
  amount.addEventListener("input", () => figure(amount));
  zec.addEventListener("input", () => figure(zec));

  /** While a payment is on its way there is no form, so that nobody pays twice. */
  const on = (what) => {
    form.hidden = what === "underway";
    if (what !== "over") return out.scrollIntoView({ block: "center" });
    state.has = undefined;
    [amount, zec, back].forEach((input) => { input.value = ""; });
    [out, sums, said].forEach((node) => show(node));
  };
  const follow = ([panel, stop]) => { state.stop = stop; show(out, panel); };

  const go = button("Ask for an offer", async () => {
    const usdt = number(amount), refund = back.value.trim(), wrong = trouble(refund) ?? await giveaway(refund);
    if (!isAddress(to.value.trim())) throw new Error("The address on BNB Chain is not complete.");
    if (!(usdt >= 1)) throw new Error("From 1 USDT on.");
    if (wrong) throw new Error(wrong);
    state.stop?.();
    show(out, el("section.panel", busy("Asking 1Click…")));
    try {
      const { quote } = await askBack({ to: to.value.trim(), amount: parseEther(String(usdt)), back: refund });
      follow(payment({ quote, to: to.value.trim(), refund }, on));
    } catch (error) { show(out); throw error; }
  }, "button.main");
  const noir = button("Use NoirWallet", async () => {
    back.value = await shieldedAddress();
    ({ free: state.has, fresh: state.fresh } = await balance());
    purse();
    if (sums.children.length) return figure(document.activeElement === zec ? zec : amount);
    state.price ??= inWords((await guessBack(parseEther("10"))).quote).price;
    purse();
  }, "button.quiet");
  const form = el("section.panel.form", toField, el(".two", amountField, zecField), sums, backField, el(".row", noir), said, about(), el(".row", go));
  show(root, el(".stack", testnet && el("p.trouble", "There is no play money for this half: the ZEC and the dollars are real, and the dollars arrive on BNB Chain."), form, out,
    el("section.panel", el("h2", "Who can see what"), el("p", "The one you pay gets USDT from the swap service. Anybody can follow it back to the edge of Zcash's shielded pool: so much ZEC came out, at this time, with this address for a refund. There the trail ends, if nobody has seen that address before. So this page wants a new one for every payment, and none that a nest pays to."),
      el("p", "What could still give you away is the amount. If 0.0612 ZEC went into the pool yesterday and 0.0612 ZEC comes out today, that is a good guess. So let some time pass, and pay another amount than your nest put in."),
      el("p", "1Click also sees the internet address you ask from."))));
  const earlier = underway(on); // this page was left in the middle of a payment
  if (earlier) follow(earlier);
  return () => { state.round++; state.stop?.(); };
}
