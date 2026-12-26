// From the pay to the swap, on a copy of BNB Chain, with an offer that the real 1Click makes while the test runs.
import assert from "node:assert/strict";
import { formatEther, parseEther } from "viem";
import { nestAbi, nestsAbi, readNest, tokenAbi, USDT } from "../../js/nest.js";
import { status } from "../../js/oneclick.js";
import { setStage, warmUp, ZEC } from "./stage.mjs";

const stage = await setStage({ port: 8580 }), { client, network, person, mined, script, log } = stage;
const balance = async (address) => formatEther(await client.readContract({ address: USDT, abi: tokenAbi, functionName: "balanceOf", args: [address] }));
const owner = await person("owner"), payer = await person("payer", { usdt: "1000" }), keeper = await person("keeper");

// The payer gets an address that nothing stands at yet, and pays as always.
const settings = [owner.address, 1000, ZEC];
const nest = await client.readContract({ address: network.nests, abi: nestsAbi, functionName: "addressOf", args: settings });
assert.equal(await client.getCode({ address: nest }), undefined);
const pay = async (usdt) => mined(await payer.wallet.writeContract({ address: USDT, abi: tokenAbi, functionName: "transfer", args: [nest, parseEther(usdt)] }));
await pay("300");
const made = await mined(await keeper.wallet.writeContract({ address: network.nests, abi: nestsAbi, functionName: "split", args: settings }));
log(`300 USDT arrived, and the nest was made and split them (${made.gasUsed} gas)`);
assert.equal(await balance(owner.address), "270");
let now = await readNest(client, nest);
assert.deepEqual([now.egg, now.waiting, now.owner, now.home, now.zec, now.share], [parseEther("30"), 0n, owner.address, owner.address, ZEC, 1000]);

// More pay arrives, and somebody looks after the nest.
await pay("50");
const keep = () => script("keep", keeper, "--once", "--silent", "--network", stage.networkFile);
await keep();
assert.equal(await balance(owner.address), "315");
await warmUp(stage, nest);
await keep();
now = await readNest(client, nest);
assert.equal(now.egg, 0n);
assert.equal(now.hatches.length, 1);
const [{ deposit, amountIn, amountOut }] = now.hatches;
assert.equal(amountIn, parseEther("35"));
assert.equal(await balance(deposit), "35");
assert.equal(await client.readContract({ address: network.nests, abi: nestsAbi, functionName: "claimedBy", args: [deposit] }), nest);
log(`35 USDT went to ${deposit} for ${Number(amountOut) / 1e8} ZEC`);

// The real 1Click knows this address, and what it would do with the money. On the real chain it never got any.
const { status: state, quoteResponse } = await status(deposit);
assert.equal(state, "PENDING_DEPOSIT");
assert.equal(quoteResponse.quoteRequest.recipient, ZEC);
assert.equal(quoteResponse.quoteRequest.refundTo, owner.address.toLowerCase());
assert.equal(quoteResponse.quoteRequest.amount, String(amountIn));

// An offer is good for once, whoever brings it.
await assert.rejects(client.simulateContract({ account: owner.account, address: nest, abi: nestAbi, functionName: "hatch", args: ["0x"] }));
log("all of it works");
process.exit(0);
