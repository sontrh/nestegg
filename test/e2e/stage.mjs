// What the end-to-end tests share: a copy of BNB Chain with the real USDT on it, and Nestegg put there by the same script
// that puts it on the real one. Offers come from the real 1Click, but nothing on this copy is ever paid to it. Needs
// forge's output in out/ and anvil.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTestClient, createWalletClient, encodeAbiParameters, http, keccak256, numberToHex, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bsc } from "viem/chains";
import { connect, nestAbi, USDT } from "../../js/nest.js";

const FORK = process.env.BSC_RPC ?? "https://bsc-rpc.publicnode.com";
/** A test vector of Zcash's. Nobody owns it. */
export const ZEC = "u1ay3aawlldjrmxqnjf5medr5ma6p3acnet464ht8lmwplq5cd3ugytcmlf96rrmtgwldc75x94qn4n8pgen36y8tywlq6yjk7lkf3fa8wzjrav8z2xpxqnrnmjxh8tmz6jhfh425t7f3vy6p4pd3zmqayq49efl2c4xydc0gszg660q9p";
export const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export async function setStage({ port = 8580 } = {}) {
  const rpc = `http://127.0.0.1:${port}`, children = [], began = Date.now(), bot = (name) => new URL(`../../bot/${name}.mjs`, import.meta.url).pathname;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "nestegg-")), networkFile = path.join(folder, "networks.json");
  const log = (...words) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)}s`, ...words);
  const run = (command, args, env) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: "inherit" });
    children.push(child);
    return new Promise((resolve) => child.on("exit", resolve));
  };
  process.on("exit", () => {
    children.forEach((child) => child.kill());
    fs.rmSync(folder, { recursive: true, force: true });
  });

  run("anvil", ["--fork-url", FORK, "--fork-block-number=-5", "--port", String(port), "--chain-id", "56", "--hardfork", "prague", "--block-time", "1", "--silent"]);
  const client = connect(56, rpc), chain = createTestClient({ mode: "anvil", chain: bsc, transport: http(rpc, { timeout: 60_000 }) });
  // Until the copy has made a block of its own, it asks the public node for the newest one, and that node may not have it yet.
  for (let tries = 0, first; ; tries++) {
    try {
      const now = await client.getBlockNumber({ cacheTime: 0 });
      if (now > (first ??= now)) break;
      if (tries > 60) throw new Error("the copy of the chain makes no blocks");
    } catch (error) { if (tries > 60) throw error; }
    await pause(0.5);
  }
  const mined = async (hash) => {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
    assert.equal(receipt.status, "success");
    return receipt;
  };
  /** Somebody with BNB and USDT, and a file with their key for a script to use. */
  const person = async (name, { bnb = "1", usdt = "0" } = {}) => {
    const key = generatePrivateKey(), account = privateKeyToAccount(key), file = path.join(folder, `${name}.key`);
    await chain.setBalance({ address: account.address, value: parseEther(bnb) });
    // The balances of BNB Chain's USDT are its second slot.
    const slot = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [account.address, 1n]));
    await chain.setStorageAt({ address: USDT, index: slot, value: numberToHex(parseEther(usdt), { size: 32 }) });
    fs.writeFileSync(file, key, { mode: 0o600 });
    return { key, address: account.address, account, file, wallet: createWalletClient({ account, chain: bsc, transport: http(rpc, { timeout: 60_000 }) }) };
  };
  const script = (name, who, ...args) => run(process.execPath, [bot(name), "--rpc", rpc, ...args], { KEY_FILE: who.file });

  assert.equal(await script("deploy", await person("deployer"), "--out", networkFile), 0);
  const all = JSON.parse(fs.readFileSync(networkFile, "utf8"));
  all[56].rpc = [rpc];
  fs.writeFileSync(networkFile, JSON.stringify(all));
  log("Nestegg is on the copy");
  return { rpc, client, chain, network: all[56], networkFile, person, mined, script, log, folder };
}

/** On the copy an hour can pass for one egg, while the clock stays right for 1Click. */
export async function warmUp({ client, chain }, address) {
  const slot = numberToHex(5, { size: 32 }); // Nest.warm
  assert.equal(BigInt(await client.getStorageAt({ address, slot })), await client.readContract({ address, abi: nestAbi, functionName: "warm" }));
  const { timestamp } = await client.getBlock();
  await chain.setStorageAt({ address, index: slot, value: numberToHex(timestamp - 3600n, { size: 32 }) });
}
