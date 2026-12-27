#!/usr/bin/env node
// Looks after all nests: splits what arrives, and hatches eggs when they are due. Anybody can run one. It needs a little
// BNB for gas and holds nobody's money. The nests check everything it brings.
//
//   KEY_FILE=~/keeper.key node bot/keep.mjs [--testnet] [--every 30] [--once] [--rpc URL] [--network FILE] [--silent]
//
// --silent does not tell 1Click about a payment. It finds out by itself, a little later.
import { parseArgs } from "node:util";
import { formatEther, formatUnits } from "viem";
import { due, listNests, nestAbi, nextStep, offerFor, readNest } from "../js/nest.js";
import { announce } from "../js/oneclick.js";
import { log, pause, start } from "./kit.mjs";

const ONE = 10n ** 18n; // smaller payments wait for more
const { values: options } = parseArgs({
  options: { testnet: { type: "boolean" }, every: { type: "string", default: "30" }, once: { type: "boolean" }, rpc: { type: "string" }, network: { type: "string" }, silent: { type: "boolean" } },
});
const { network, client, call, address: us } = start(options);
const later = new Map(); // nests whose egg did not find a good enough price: when to ask again
const usdt = (amount) => `${Number(formatEther(amount)).toFixed(2)} USDT`;

async function look(address, now) {
  const nest = await readNest(client, address);
  if (nest.waiting >= ONE) {
    const { transactionHash } = await call(address, nestAbi, "split");
    log(address, "split", usdt(nest.waiting), transactionHash);
    return look(address, now);
  }
  const amount = due(nest, now);
  if (!amount || now < (later.get(address) ?? 0)) return;
  const { answer, offer, price, worth } = await offerFor(client, nest, amount);
  if (price < nest.leastPrice || worth < 9000) {
    later.set(address, nextStep(nest.warm, now));
    return log(address, `${usdt(amount)} would come out at ${price / 100}%, the nest wants ${nest.leastPrice / 100}% now`);
  }
  const { transactionHash, gasUsed } = await call(address, nestAbi, "hatch", [offer]);
  const { depositAddress, amountOut } = answer.quote;
  log(address, "hatched", usdt(amount), `into ${formatUnits(BigInt(amountOut), 8)} ZEC by way of ${depositAddress}`, transactionHash, `${gasUsed} gas`);
  if (!options.silent && !options.testnet) await announce(depositAddress, transactionHash).catch(() => {}); // only makes it faster
}

log("looking after nests from", us);
do {
  try {
    const now = Number((await client.getBlock()).timestamp);
    for (const nest of await listNests(client, network.nests)) await look(nest, now).catch((error) => log(nest, "trouble:", error.shortMessage ?? error.message));
  } catch (error) {
    log("trouble:", error.shortMessage ?? error.message);
  }
  if (!options.once) await pause(Number(options.every));
} while (!options.once);
