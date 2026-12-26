#!/usr/bin/env node
// Puts Nestegg on BNB Chain: the reader of 1Click's offers, and the contract that nests come from. Neither has an owner.
// Writes the addresses into js/networks.json. Run `forge build` first.
//
//   KEY_FILE=~/deployer.key node bot/deploy.mjs [--rpc URL] [--out FILE]
import fs from "node:fs";
import { parseArgs } from "node:util";
import { formatEther } from "viem";
import { networks } from "../js/nest.js";
import { KEY } from "../js/oneclick.js";
import { start } from "./kit.mjs";

const file = new URL("../js/networks.json", import.meta.url).pathname;
const { values: options } = parseArgs({ options: { rpc: { type: "string" }, out: { type: "string", default: file } } });
const { chainId, client, address, wallet, done } = start({ rpc: options.rpc });

async function deploy(name, args) {
  const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL(`../out/${name}.sol/${name}.json`, import.meta.url)));
  const { contractAddress, gasUsed } = await done(await wallet.deployContract({ abi, bytecode: bytecode.object, args }));
  console.log(name, contractAddress, `(${gasUsed} gas)`);
  return contractAddress;
}

console.log("deploying from", address, "with", formatEther(await client.getBalance({ address })), "BNB");
const reader = await deploy("OneClick", [KEY]);
const nests = await deploy("Nests", [reader]);
const all = fs.existsSync(options.out) ? JSON.parse(fs.readFileSync(options.out, "utf8")) : structuredClone(networks);
Object.assign(all[chainId], { nests, reader });
fs.writeFileSync(options.out, JSON.stringify(all, null, 2) + "\n");
