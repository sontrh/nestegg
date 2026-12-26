// Writes quotes.json: real offers of 1Click's, asked for once and never used. No money goes to any of them.
// The Zcash addresses are test vectors that Zcash publishes. Nobody owns them.
import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { writeFileSync } from "node:fs";
import { base58 } from "@scure/base";
import { ask, encode } from "../../js/oneclick.js";

const zec = "u1ay3aawlldjrmxqnjf5medr5ma6p3acnet464ht8lmwplq5cd3ugytcmlf96rrmtgwldc75x94qn4n8pgen36y8tywlq6yjk7lkf3fa8wzjrav8z2xpxqnrnmjxh8tmz6jhfh425t7f3vy6p4pd3zmqayq49efl2c4xydc0gszg660q9p";
const other = "u1ddnjsdcpm36r6aq79n3s68shjweksnmwtdltrh046s8m6xcws9ygyawalxx8n6hg6vegk0wh8zjnafxgh6msppjsljvyt0ynece3lvm0";
const home = "0x1111111111111111111111111111111111111111";
const usdt = (n) => BigInt(n) * 10n ** 18n;

/** The text that 1Click signs, put together as its SDK does. */
function text({ quoteRequest: q, quote, timestamp }) {
  const request = { dry: q.dry, swapType: q.swapType, slippageTolerance: q.slippageTolerance, originAsset: q.originAsset, depositType: q.depositType, destinationAsset: q.destinationAsset, amount: q.amount, refundTo: q.refundTo, refundType: q.refundType, recipient: q.recipient, recipientType: q.recipientType, deadline: q.deadline, quoteWaitingTimeMs: q.quoteWaitingTimeMs || undefined, referral: q.referral || undefined };
  const all = { ...request, ...quote, timestamp };
  return `{${Object.keys(all).sort().filter((key) => all[key] !== undefined).map((key) => `${JSON.stringify(key)}:${JSON.stringify(all[key])}`).join(",")}}`;
}

const wanted = {
  five: { amount: usdt(5) },
  twenty: { amount: usdt(20) },
  thousand: { amount: usdt(1000) },
  uneven: { amount: 123456789012345678901n },
  hiddenFee: { amount: usdt(20), appFees: [{ recipient: "somebody.near", fee: 300 }] },
  smallHiddenFee: { amount: usdt(1000), appFees: [{ recipient: "somebody.near", fee: 100 }] },
  slippage: { amount: usdt(20), slippageTolerance: 5000 },
  referral: { amount: usdt(20), referral: "somebody" },
  waiting: { amount: usdt(20), quoteWaitingTimeMs: 3000 },
  flexible: { amount: usdt(20), swapType: "FLEX_INPUT" },
  otherZec: { amount: usdt(20), zec: other },
  otherHome: { amount: usdt(20), home: "0x2222222222222222222222222222222222222222" },
  refundSoon: { amount: usdt(20), hours: 1 / 60 },
  refundLate: { amount: usdt(20), hours: 24 * 365 },
};
const quotes = {};
let last;
for (const [name, how] of Object.entries(wanted)) {
  const answer = await ask({ zec, home, ...how });
  quotes[name] = { offer: encode(answer), text: text(answer), out: answer.quote.amountOut, made: Math.floor(Date.parse(answer.timestamp) / 1000), refund: Math.floor(Date.parse(answer.quoteRequest.deadline) / 1000) };
  last = answer;
  console.log(name.padEnd(15), `${answer.quote.amountInUsd} usd into ${answer.quote.amountOutUsd}`);
}

// One more, with a key of our own (made from a sentence, so it is no secret) and a hash that begins with a zero byte.
const seed = createHash("sha256").update("a key that signs offers in Nestegg's tests").digest();
const ours = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
const key = "0x" + createPublicKey(ours).export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
for (let hash, estimate = 1; hash?.[0] !== 0; estimate++) {
  last.quote.timeEstimate = estimate;
  hash = createHash("sha256").update(text(last)).digest();
  last.signature = `ed25519:${base58.encode(sign(null, Buffer.from(base58.encode(hash)), ours))}`;
}
quotes.zeroInFront = { offer: encode(last), text: text(last), key };
writeFileSync(new URL("quotes.json", import.meta.url), JSON.stringify({ zec, other, home, ...quotes }, null, 1) + "\n");
