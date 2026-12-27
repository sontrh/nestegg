// Three questions, and an address.
import { isAddress } from "viem";
import { nestAbi, nestAddress, nestsAbi } from "../js/nest.js";
import { trouble } from "../js/zec.js";
import { testnet } from "./network.js";
import { about, shieldedAddress } from "./noir.js";
import { remember } from "./nest.js";
import { button, copy, el, field, show } from "./ui.js";
import { client, connectWallet, network, send } from "./wallet.js";
import { qr } from "./qr.js";

const EXAMPLE = "u1ay3aawlldjrmxqnjf5medr5ma6p3acnet464ht8lmwplq5cd3ugytcmlf96rrmtgwldc75x94qn4n8pgen36y8tywlq6yjk7lkf3fa8wzjrav8z2xpxqnrnmjxh8tmz6jhfh425t7f3vy6p4pd3zmqayq49efl2c4xydc0gszg660q9p"; // one of Zcash's own, nobody's

export function makePage(root) {
  const [zec, zecField] = field("Your shielded Zcash address", { rows: 3, name: "zec", placeholder: "u1…" }), wrong = el("p.trouble");
  const share = el("input", { type: "range", min: 1, max: 100, value: 10, name: "share" }), said = el("b", "10%");
  const [owner, ownerField] = field("Your wallet on BNB Chain", { name: "owner", placeholder: "0x…" }, "The rest of your pay goes there, and refunds, too. Only this wallet can change the nest or take from it."), bad = el("p.trouble");
  const out = el("div");
  const use = (input, ask) => button("Use my wallet", async () => { input.value = await ask(); update(); }, "button.quiet");

  function update() {
    const [z, o] = [zec.value.trim(), owner.value.trim()], zecTrouble = z && trouble(z), ownerTrouble = o && !isAddress(o) && "This is not an address on BNB Chain.";
    wrong.textContent = zecTrouble || "";
    bad.textContent = ownerTrouble || "";
    said.textContent = `${share.value}%`;
    show(out, !z || !o || zecTrouble || ownerTrouble ? null : result({ owner: o, share: Number(share.value) * 100, zec: z }));
  }
  [zec, owner, share].forEach((input) => { input.oninput = update; });
  show(root, el(".stack",
    el("section.panel.form", el("h2", "1. Where the savings go"), zecField, wrong, el(".row", use(zec, shieldedAddress), testnet && button("Use an example", () => { zec.value = EXAMPLE; update(); }, "button.quiet")), about(),
      el("p.small", "Everybody will be able to see that your nest pays to this address, though not what is on it. So use it for nothing else.")),
    el("section.panel.form", el("h2", "2. How much of every pay"), el("label.slide", el("span", "Put aside ", said), share)),
    el("section.panel.form", el("h2", "3. Whose it is"), ownerField, bad, el(".row", use(owner, connectWallet))),
    out));
}

function result(settings) {
  if (!network.nests) {
    return el("section.panel", el("h2", "Almost"), el("p", `Nestegg is not on ${network.name} yet, so there is no address to give out. `, el("a", { href: "#/practice" }, "The practice"), " shows how it works."));
  }
  const nest = nestAddress(network.nests, settings.owner, settings.share, settings.zec), done = el("div");
  const args = [settings.owner, settings.share, settings.zec];
  const make = button("Make it now", async () => {
    // Our own arithmetic has to agree with the contract before anybody sends money there.
    if (await client.readContract({ address: network.nests, abi: nestsAbi, functionName: "addressOf", args }) !== nest) throw new Error("The contract names another address. Do not use this one, and please tell us.");
    await send(network.nests, nestsAbi, "split", args);
    if (await client.readContract({ address: nest, abi: nestAbi, functionName: "zec" }) !== settings.zec) throw new Error("The nest has other settings than yours. Do not use it, and please tell us.");
    remember(nest, settings);
    show(done, el("p", "It is there. ", el("a", { href: `#/nest/${nest}` }, "Look at your nest")));
  }, "button.main");
  return el("section.panel", el("h2", "Your nest"), el(".card", el(".qr", qr(nest)), el("div",
    el("p.big", el("code", { id: "address" }, nest)), el(".row", copy(nest)),
    el("p", testnet ? "On BNB Chain you would give this address to whoever pays you. Here you can play your own client: make the nest, and look at it." : "Give this address to whoever pays you in USDT on BNB Chain. Make the nest first. It costs about a cent, and then it keeps your settings itself. After that, send it 1 USDT and split it, to see for yourself that it works."),
    el(".row", make), done)));
}
