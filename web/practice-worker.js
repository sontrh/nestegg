// The practice page's other thread: the chain in the page, the people around the nest, and the real 1Click.
import { bytesToHex, parseEther } from "viem";
import { due, USDT } from "../js/nest.js";
import { ask, encode } from "../js/oneclick.js";
import code from "./contracts.json" with { type: "json" };
import { Garden } from "./engine.js";

// Two addresses from the test vectors of Zcash's specification. Nothing is ever sent there.
const ZEC = "u1ay3aawlldjrmxqnjf5medr5ma6p3acnet464ht8lmwplq5cd3ugytcmlf96rrmtgwldc75x94qn4n8pgen36y8tywlq6yjk7lkf3fa8wzjrav8z2xpxqnrnmjxh8tmz6jhfh425t7f3vy6p4pd3zmqayq49efl2c4xydc0gszg660q9p";
const FOX_ZEC = "u1ddnjsdcpm36r6aq79n3s68shjweksnmwtdltrh046s8m6xcws9ygyawalxx8n6hg6vegk0wh8zjnafxgh6msppjsljvyt0ynece3lvm0";
const wallet = () => bytesToHex(crypto.getRandomValues(new Uint8Array(20)));
const now = () => Math.floor(Date.now() / 1000);

let garden, nest, you, offer;
const [payer, helper, fox] = [wallet(), wallet(), wallet()];
/** One after the other: this EVM does one thing at a time. */
const eggNow = async () => ({ egg: await garden.read(nest, "egg"), warm: Number(await garden.read(nest, "warm")) });
const bring = (offer, from) => garden.call(nest, "hatch", [offer], from);
/** What the egg holds, rounded, as somebody who wants to hatch it would ask for. */
const amount = async () => due(await eggNow(), garden.time);

const acts = {
  /** A nest is only an address at first. The practice begins an hour ago, so that the egg is due when it is needed. */
  async open(share) {
    garden = await Garden.open(code, now() - 3600);
    you = wallet();
    nest = await garden.read(garden.nests, "addressOf", you, share, ZEC);
    acts.share = share;
    return { nest, you, zec: ZEC };
  },

  /** Somebody pays, and somebody has it split. */
  async pay(usdt) {
    const before = await garden.balanceOf(you);
    await garden.call(USDT, "mint", [nest, parseEther(String(usdt))], payer);
    const { gas } = await garden.call(garden.nests, "split", [you, acts.share, ZEC], helper);
    const { egg } = await eggNow();
    return { gas, home: await garden.balanceOf(you) - before, egg };
  },

  /** An honest offer, asked for now. */
  async ask() {
    garden.time = now();
    const answer = await ask({ amount: await amount(), zec: ZEC, home: you });
    offer = encode(answer);
    return { quote: answer.quote, signature: answer.signature, timestamp: answer.timestamp };
  },

  async hatch() {
    garden.time = now();
    const { gas } = await bring(offer, helper);
    return { gas, ...(await eggNow()) };
  },

  /** What the fox tries. Every one of these has to be refused by the contracts. */
  async cheat(name) {
    garden.time = now();
    const much = { amount: await amount(), zec: ZEC, home: you };
    if (name === "elsewhere") return void await bring(encode(await ask({ ...much, zec: FOX_ZEC })), fox);
    if (name === "refund") return void await bring(encode(await ask({ ...much, home: fox })), fox);
    if (name === "fee") return void await bring(encode(await ask({ ...much, appFees: [{ recipient: "fox.near", fee: 300 }] })), fox);
    if (name === "numbers") {
      const [honest, poor] = await Promise.all([ask(much), ask({ ...much, appFees: [{ recipient: "fox.near", fee: 300 }] })]);
      const { amountOut, amountOutFormatted, amountOutUsd, minAmountOut } = honest.quote;
      return void await bring(encode({ ...poor, quote: { ...poor.quote, amountOut, amountOutFormatted, amountOutUsd, minAmountOut } }), fox);
    }
    if (name === "old") {
      const honest = encode(await ask(much));
      garden.time += 3600;
      try { return void await bring(honest, fox); } finally { garden.time = now(); }
    }
    if (name === "take") return void await garden.call(nest, "take", [much.amount], fox);
    if (name === "again") return void await bring(offer, fox);
  },
};

// One thing at a time, in the order it was asked.
let line = Promise.resolve();
onmessage = ({ data: { id, name, args } }) => {
  line = line.then(() => acts[name](...args)).then((result) => postMessage({ id, result }), (error) => postMessage({ id, error: error.message, args: error.args }));
};
