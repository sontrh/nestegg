// Talks to 1Click, the swap service of NEAR Intents, and writes its answers down for the contract.
import { base58 } from "@scure/base";
import { bytesToHex, encodeAbiParameters, getAddress, parseAbiParameters } from "viem";

const API = "https://1click.chaindefuser.com/v0";
export const USDT = "0x55d398326f99059fF775485246999027B3197955";
/** The key that 1Click signs with, as its own SDK has it: ed25519:reYaWhvwu8Jzo3WUM3zhn6VrhuMEF4eADL17qtRVifc */
export const KEY = "0x0cb7e949e3871ecf284a50b8e774ab29b3f7b2363e398cef1df2e94457b7e943";

const OFFER = parseAbiParameters([
  "Offer offer",
  "struct Offer { uint256 amountIn; string amountInFormatted; string amountInUsd; uint256 amountOut; string amountOutFormatted; string amountOutUsd; string deadline; address depositAddress; uint256 minAmountOut; string refundFee; uint256 timeEstimate; string timeWhenInactive; string timestamp; string withdrawFee; bytes32 r; bytes32 s; }",
]);

async function quote(body, tries = 3) {
  const response = await fetch(`${API}/quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("1Click does not answer. Try again in a minute."); });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return answer;
  // Now and then 1Click stumbles over its own bridge. A moment later it works.
  if (tries > 1 && (response.status >= 500 || /deposit address/i.test(answer.message))) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return quote(body, tries - 1);
  }
  throw new Error(`1Click: ${inDollars(answer.message ?? response.status)}`);
}
/** 1Click names the least amount in the smallest unit of USDT, and nobody can read that. */
const inDollars = (message) => String(message).replace(/\d{16,}/g, (units) => `${Math.ceil(units / 1e16) / 100} USDT`);
const [USDT_ON_BNB, NATIVE_ZEC] = [`nep141:bnb-${USDT.toLowerCase()}.omdep.near`, "nep141:zec.omft.near"];
const SAME = { dry: false, slippageTolerance: 100, depositType: "ORIGIN_CHAIN", recipientType: "DESTINATION_CHAIN", refundType: "ORIGIN_CHAIN" };
const until = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();

/** Ask for an offer: this much USDT into ZEC at `zec`, refunds to `home`. */
export const ask = ({ amount, zec, home, hours = 2, ...more }) => quote({
  ...SAME, swapType: "EXACT_INPUT", originAsset: USDT_ON_BNB, destinationAsset: NATIVE_ZEC, amount: String(amount), recipient: zec,
  refundTo: home.toLowerCase(), // 1Click signs this as we write it, and the contract writes it in small letters
  deadline: until(hours), ...more,
});

/** The way back: ZEC into exactly this much USDT for `to`, refunds to the Zcash address `back`. */
export const askBack = ({ amount, to, back, hours = 3, ...more }) => quote({
  ...SAME, swapType: "EXACT_OUTPUT", originAsset: NATIVE_ZEC, destinationAsset: USDT_ON_BNB, amount: String(amount), recipient: to, refundTo: back, deadline: until(hours), ...more,
});

/** What the way back would cost right now. Nobody is going to pay this, so 1Click gets two addresses that belong to nobody. */
export const guessBack = (amount) => askBack({ amount, to: "0x0000000000000000000000000000000000000001", back: "t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs", dry: true });

/** An answer about the way back, in numbers that people read: ZEC, and everything else in USDT. */
export function inWords({ amountIn, amountOut, amountInUsd, amountOutUsd }) {
  const zec = Number(amountIn) / 1e8, usdt = Number(BigInt(amountOut) / 10n ** 12n) / 1e6, worth = (Number(amountInUsd) / Number(amountOutUsd)) * usdt;
  return { zec, usdt, worth, cost: worth - usdt, price: worth / zec };
}

/** An answer of 1Click's, as the bytes that Nest.hatch takes. */
export function encode({ quote, timestamp, signature }) {
  const signed = bytesToHex(base58.decode(signature.replace("ed25519:", "")));
  return encodeAbiParameters(OFFER, [{
    ...quote, amountIn: BigInt(quote.amountIn), amountOut: BigInt(quote.amountOut), minAmountOut: BigInt(quote.minAmountOut),
    depositAddress: getAddress(quote.depositAddress), timeEstimate: BigInt(quote.timeEstimate),
    refundFee: quote.refundFee ?? "", withdrawFee: quote.withdrawFee ?? "", timestamp, r: signed.slice(0, 66), s: `0x${signed.slice(66)}`,
  }]);
}

/** What became of a swap: its status, and the transactions on every chain. */
export async function status(deposit) {
  const response = await fetch(`${API}/status?depositAddress=${deposit}`);
  if (!response.ok) throw new Error(`1Click: ${response.status}`);
  return response.json();
}

/** Tell 1Click that the USDT is on its way. It would see that by itself, a little later. */
export const announce = (depositAddress, txHash) =>
  fetch(`${API}/deposit/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ depositAddress, txHash }) });
