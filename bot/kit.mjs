// What the scripts in this folder share: a key file, a network, and a way to send a transaction and wait for it.
import fs from "node:fs";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chains, connect, networks } from "../js/nest.js";

export const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
export const log = (...words) => console.log(new Date().toISOString().slice(0, 19), ...words);

/** @param options  { testnet, rpc, network }: BNB Testnet, another node, or another file in the shape of js/networks.json */
export function start({ testnet, rpc, network: file } = {}) {
  const chainId = testnet ? 97 : 56, network = (file ? JSON.parse(fs.readFileSync(file, "utf8")) : networks)[chainId];
  const client = connect(chainId, rpc), transport = http(rpc ?? network.rpc[0], { timeout: 60_000 });
  if (!process.env.KEY_FILE) throw new Error("KEY_FILE: a file with the private key of a wallet that holds a little BNB, and nothing else");
  const account = privateKeyToAccount(fs.readFileSync(process.env.KEY_FILE, "utf8").trim());
  const wallet = createWalletClient({ account, chain: chains[chainId], transport });

  const done = async (hash) => {
    // Two blocks more than needed: a public node is many machines, and the next question may go to one that is behind.
    const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 3, timeout: 120_000 });
    if (receipt.status !== "success") throw new Error(`failed: ${hash}`);
    return receipt;
  };
  /** Send a call, if a dry run says that it works. Things may change in between, so it takes some more gas along. */
  const call = async (address, abi, functionName, args = []) => {
    const what = { account, address, abi, functionName, args }, { request } = await client.simulateContract(what);
    return done(await wallet.writeContract({ ...request, gas: ((await client.estimateContractGas(what)) * 13n) / 10n }));
  };
  return { chainId, network, client, address: account.address, wallet, done, call };
}
