// The practice page: a payday, a fox, an egg that hatches, and what is left to see. The chain runs in the worker.
import { button, date, el, money, percent, reason, short, show, usdt, wait, zec } from "./ui.js";
import { openScene } from "./scene.js";

const PAGES = ["Payday", "The fox", "It hatches", "Into the mist"];
const TRICKS = [
  ["elsewhere", "Bring a real offer that sends the ZEC to the fox"],
  ["refund", "Bring a real offer that sends refunds to the fox, and hope that the swap fails"],
  ["fee", "Hide a fee of 3% for the fox in a real offer"],
  ["numbers", "The same, and write better numbers over it"],
  ["old", "Bring an honest offer an hour late, when the price has moved"],
  ["take", "Just take the egg"],
];

export function startPractice(root) {
  const worker = new Worker("practice-worker.js", { type: "module" }), asked = new Map();
  let serial = 0;
  worker.onmessage = ({ data: { id, result, error, args } }) => {
    const [resolve, reject] = asked.get(id);
    asked.delete(id);
    if (error === undefined) resolve(result);
    else reject(Object.assign(new Error(error), { args }));
  };
  const ask = (name, ...args) => new Promise((resolve, reject) => {
    asked.set(++serial, [resolve, reject]);
    worker.postMessage({ id: serial, name, args });
  });

  const scene = openScene(), text = el("section.panel.words"), pages = el("ol.pages", PAGES.map((name) => el("li", name)));
  const everybody = el("ul.seen"), you = el("ul.seen");
  const see = (list, ...what) => list.append(el("li", ...what));
  show(root, pages, scene.root, text, el(".two", el("section.panel", el("h3", "What everybody sees"), everybody), el("section.panel", el("h3", "What only you see"), you)));
  see(everybody, "A nest, and who made it. Nothing has arrived.");
  see(you, "It is yours.");
  const turn = (page, ...what) => {
    [...pages.children].forEach((node, i) => node.toggleAttribute("aria-current", i === page));
    show(text, ...what);
  };

  let nest, egg = 0n, saved = 0;
  const size = () => (egg === 0n ? 0 : Math.min(0.78, 0.3 + Math.log10(1 + Number(egg / 10n ** 16n) / 100) * 0.2));

  // ── I ──
  function payday() {
    const share = el("input", { type: "range", min: 1, max: 50, value: 10 }), said = el("b", "10%"), out = el("div"), go = el(".row");
    share.oninput = () => { said.textContent = `${share.value}%`; };
    const pay = (amount) => button(`Get paid ${amount.toLocaleString("en")} USDT`, async () => {
      if (!nest) {
        share.disabled = true;
        show(out, el("p", el("span.wait"), "Starting the chain in this page…"));
        nest = await ask("open", Number(share.value) * 100);
      }
      const [result] = await Promise.all([ask("pay", amount), scene.pay()]);
      egg = result.egg;
      await Promise.all([scene.home(), scene.grow(size())]);
      show(out, el("p", `${usdt(result.home)} went on to your wallet. The egg holds ${usdt(egg)} now.`, el("small", ` ${result.gas.toLocaleString("en")} gas`)));
      if (everybody.dataset.fresh !== "no") show(everybody);
      everybody.dataset.fresh = "no";
      see(everybody, `${amount.toLocaleString("en")} USDT for ${short(nest.nest)}: ${usdt(result.home)} on to ${short(nest.you)}, the rest stays`);
      show(go, pay(100), pay(500), pay(2000), egg >= 5n * 10n ** 18n ? button("Next page", fox, "button.main") : el("p.small", "An egg can hatch from 5 USDT on. Get paid some more."));
    });
    show(go, pay(100), pay(500), pay(2000));
    turn(0, el("h2", "Payday"), el("p", "This nest is an address on BNB Chain. You give it to whoever pays you, once. They pay as always."),
      el("label.slide", el("span", "Put aside ", said), share), go, out);
  }

  // ── II ──
  async function fox() {
    const villain = scene.fox(), done = new Set(), next = el(".row");
    const list = TRICKS.map(([name, what]) => {
      const answer = el("p.refused"), go = button("Try", async () => {
        villain.reach();
        show(answer, el("span.wait"), "The contract looks at it…");
        const why = await ask("cheat", name).then(() => undefined, (error) => error);
        villain.away();
        if (why?.message.startsWith("1Click")) return show(answer, `${why.message}. Try again in a moment.`);
        show(answer, why ? `Refused. ${reason(why)}` : "It worked. That should never happen: please tell us.");
        answer.dataset.outcome = why ? "refused" : "through";
        done.add(name);
        if (done.size === 1) show(next, button("Next page", async () => { await villain.leave(); hatch(); }, "button.main"));
      });
      return el("li", el("p", what), go, answer);
    });
    turn(1, el("h2", "The fox"), el("p", "Anybody may hatch your egg, so that you need not be there. That goes for foxes, too. The offers it brings are real: this page asks 1Click, a swap service, for them right now. And the contract is the real one."),
      el("ul.tricks", list), next);
  }

  // ── III ──
  function hatch() {
    const out = el("div"), go = el(".row");
    turn(2, el("h2", "It hatches"), el("p", "Now somebody honest comes by. They ask 1Click for the best offer there is at this moment, and bring it to the nest."), go, out);
    show(go, button("Ask for an offer", async () => {
      show(out, el("p", el("span.wait"), "Asking 1Click…"));
      const { quote, signature, timestamp } = await ask("ask");
      show(out, el("dl.facts", el("div", el("dt", "1Click offers"), el("dd", zec(quote.amountOut))), el("div", el("dt", "for"), el("dd", usdt(quote.amountIn))),
        el("div", el("dt", "worth"), el("dd", percent((Number(quote.amountOutUsd) / Number(quote.amountInUsd)) * 10_000))), el("div", el("dt", "to"), el("dd", short(nest.zec)))),
        el("p.small", `Signed at ${date(Date.parse(timestamp) / 1000)}: `, el("code", signature)));
      show(go, button("Give it to the nest", async () => {
        const steps = el("ul.steps"), step = async (words) => { steps.append(el("li", words)); await wait(350); };
        out.append(steps);
        const { gas } = await ask("hatch");
        await step("The nest writes down what 1Click must have signed, with your own two addresses in it.");
        await step("The signature fits.");
        await step("The price is good, and the offer is fresh.");
        await step(`It pays ${usdt(quote.amountIn)} to ${short(quote.depositAddress)}, an address of 1Click's for this one swap. ${gas.toLocaleString("en")} gas, about one cent.`);
        show(go);
        egg -= BigInt(quote.amountIn);
        saved = Number(quote.amountOut);
        await scene.hatch();
        await scene.grow(size());
        see(everybody, `${usdt(quote.amountIn)} became ${zec(saved)}, for ${short(nest.zec)}`);
        see(you, `Your balance: ${zec(saved)}`);
        out.append(el("p", "On the real chain the ZEC now arrives in your shielded wallet, two or three minutes later. Here the money is play money, and 1Click never gets any."));
        const again = el("p.refused");
        show(go, button("Bring the same offer again", async (node) => {
          const why = await ask("cheat", "again").then(() => undefined, (error) => error);
          show(again, why ? `Refused. ${reason(why)}` : "It worked. That should never happen: please tell us.");
          node.remove();
        }), button("Next page", mist, "button.main"));
        out.append(again);
      }, "button.main"));
    }, "button.main"));
  }

  // ── IV ──
  function mist() {
    const out = el("div"), go = el(".row");
    const spend = (what, part) => button(what, async (node) => {
      node.remove();
      const amount = Math.round(saved * part);
      saved -= amount;
      see(everybody, "Something moved in the shielded pool. No sender, no receiver, no amount.");
      see(you, `${what}: ${zec(amount)}. Your balance: ${zec(saved)}`);
      if (!go.children.length) show(out, el("p", "Can whoever paid you tell what you have left? Look at the left side. They know what went into the mist. What happened there since, nobody can say but you."),
        el(".row", el("a.button.main", { href: "#/make" }, "Make your nest"), el("a.button", { href: "#/spend" }, "Spend from it"), button("Once more", () => startAgain())));
    });
    turn(3, el("h2", "Into the mist"), el("p", "Your savings are in Zcash's shielded pool. Spend some. This last page is drawn, not run: there is no play money for that in a web page."), go, out);
    show(go, spend("Pay a friend", 0.2), spend("Buy a book", 0.1), spend("Move some to another account of yours", 0.3));
  }

  const startAgain = () => { stop(); stop = startPractice(root); };
  let stop = () => worker.terminate();
  payday();
  return () => stop();
}
