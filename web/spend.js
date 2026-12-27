// The way back: shielded ZEC goes in, and USDT comes out at any address on BNB Chain. This needs no contract of ours.
import { formatUnits, isAddress, parseEther } from "viem";
import { listNests, nestAbi } from "../js/nest.js";
import { askBack, status } from "../js/oneclick.js";
import { same, trouble } from "../js/zec.js";
import { known } from "./nest.js";
import { about, balance, pay, shieldedAddress } from "./noir.js";
import { qr } from "./qr.js";
import { testnet } from "./network.js";
import { button, busy, copy, date, el, field, link, percent, short, show } from "./ui.js";
import { client, network } from "./wallet.js";

const KEY = "nestegg:refunds";
const used = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } };
const use = (address) => localStorage.setItem(KEY, JSON.stringify([...new Set([...used(), address])]));
const ANOTHER = "Make a new one in your wallet. NoirWallet has it under Zcash settings, and Zodl does it whenever you open Receive. It belongs to the same balance.";

/** The bridge writes the refund address of every payment down in public, on NEAR. So it must not be one that says who pays. */
async function giveaway(address) {
  const nests = network.nests ? await listNests(client, network.nests) : [];
  const seen = await Promise.all(nests.map((nest) => client.readContract({ address: nest, abi: nestAbi, functionName: "zec" })));
  if ([...seen, ...Object.values(known()).map(({ zec }) => zec)].some((each) => same(address, each))) return `A nest pays to this address, so with it everybody could tell whose payment this is. ${ANOTHER}`;
  if (used().some((each) => same(address, each))) return `You gave this address with an earlier payment, so everybody could tell that the two belong together. ${ANOTHER}`;
}

export function spendPage(root) {
  const [to, toField] = field("Whom to pay: an address on BNB Chain", { placeholder: "0x…", name: "to" }), [amount, amountField] = field("How much they get, in USDT", { inputMode: "decimal", placeholder: "20", name: "amount" });
  const [back, backField] = field("A new shielded address of yours", { rows: 3, placeholder: "u1…", name: "back" }, "For a refund, if the swap fails. Everybody can read it, so take one that nobody has seen yet.");
  const said = el("p.small"), out = el("div"), state = {};
  const go = button("Ask for an offer", async () => {
    const usdt = Number(amount.value.replace(",", ".")), refund = back.value.trim(), wrong = trouble(refund) ?? await giveaway(refund);
    if (!isAddress(to.value.trim())) throw new Error("The address on BNB Chain is not complete.");
    if (!(usdt >= 1)) throw new Error("From 1 USDT on.");
    if (wrong) throw new Error(wrong);
    show(out, el("section.panel", busy("Asking 1Click…")));
    try {
      const { quote } = await askBack({ to: to.value.trim(), amount: parseEther(String(usdt)), back: refund });
      clearInterval(state.timer);
      show(out, offer(quote, usdt, to.value.trim(), refund, state));
    } catch (error) { show(out); throw error; }
  }, "button.main");
  const noir = button("Use NoirWallet", async () => {
    back.value = await shieldedAddress();
    said.textContent = "You have " + (await balance()).toFixed(4) + " ZEC there.";
  }, "button.quiet");
  show(root, el(".stack", testnet && el("p.trouble", "There is no play money for this half: the ZEC and the dollars are real, and the dollars arrive on BNB Chain."), el("section.panel.form", toField, amountField, backField, el(".row", noir), said, about(), el(".row", go)), out,
    el("section.panel", el("h2", "Who can see what"), el("p", "The one you pay gets USDT from the swap service. Anybody can follow it back to the edge of Zcash's shielded pool: so much ZEC came out, at this time, with this address for a refund. There the trail ends, if nobody has seen that address before. So this page wants a new one for every payment, and none that a nest pays to."),
      el("p", "What could still give you away is the amount. If 0.0612 ZEC went into the pool yesterday and 0.0612 ZEC comes out today, that is a good guess. So let some time pass, and pay another amount than your nest put in."),
      el("p", "1Click also sees the internet address you ask from."))));
  return () => clearInterval(state.timer);
}

const STATES = {
  PENDING_DEPOSIT: "Waiting for your ZEC.", KNOWN_DEPOSIT_TX: "Your ZEC is on its way. Zcash takes some minutes to confirm it.", PROCESSING: "Swapping.",
  SUCCESS: "Paid.", REFUNDED: "The swap failed. Your ZEC went back to your shielded address.", INCOMPLETE_DEPOSIT: "Not all of the ZEC arrived. Send the rest, or wait for the refund.", FAILED: "The swap failed.",
};
function offer({ depositAddress, amountIn, amountInUsd, amountOutUsd, timeWhenInactive }, usdt, to, refund, state) {
  const zec = formatUnits(BigInt(amountIn), 8), said = el("p"), done = el("p.big", STATES.PENDING_DEPOSIT);
  const look = async () => {
    const { status: now, swapDetails } = await status(depositAddress).catch(() => ({})), [there] = swapDetails?.destinationChainTxHashes ?? [];
    if (!now || now === done.dataset.now) return;
    done.dataset.now = now;
    if (now !== "PENDING_DEPOSIT") use(refund);
    show(done, STATES[now] ?? now, there?.hash && [" ", link(there.explorerUrl || `https://bscscan.com/tx/${there.hash}`, "See it on BNB Chain")]);
    if (["SUCCESS", "REFUNDED", "FAILED"].includes(now)) clearInterval(state.timer);
  };
  state.timer = setInterval(look, 5000);
  return el("section.panel", el("h2", `${zec} ZEC for ${usdt} USDT`),
    el("p", `${short(to)} gets ${usdt} USDT, worth ${percent((Number(amountOutUsd) / Number(amountInUsd)) * 10_000)} of what you pay. The offer is good until ${date(Date.parse(timeWhenInactive) / 1000 - 3 * 86_400)}. If more ZEC arrives than it takes, the rest comes back to you.`),
    el(".card", el(".qr", qr(`zcash:${depositAddress}?amount=${zec}`)), el("div", el("p", "With NoirWallet:"),
      el(".row", button(`Pay ${zec} ZEC`, async () => {
        const sent = await pay(depositAddress, zec);
        use(refund);
        show(said, "Sent: ", el("code", sent));
      }, "button.main")), said,
      el("p", "With any other wallet, scan this, or send ", el("b", `exactly ${zec} ZEC`), " to"), el("p", el("code", depositAddress), " ", copy(depositAddress)))),
    done);
}
