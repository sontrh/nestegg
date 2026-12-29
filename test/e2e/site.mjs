// The real pages, used by somebody with a wallet for BNB Chain and NoirWallet: a nest, a payday, an egg, and a payment out
// of the savings. BNB Chain is a copy, the offers are the real 1Click's, and nothing is ever paid to it. NoirWallet is a
// stand-in that says yes and writes down what it was asked for.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { formatEther, parseEther } from "viem";
import { nestAbi, nestsAbi, readNest, tokenAbi, USDT } from "../../js/nest.js";
import { openSite } from "./browser.mjs";
import { setStage, ZEC } from "./stage.mjs";
import { giveWallet } from "./wallet.mjs";

const stage = await setStage({ port: 8581 }), { client, network, person, mined, log } = stage;
execFileSync(process.execPath, [new URL("../../web/build.mjs", import.meta.url).pathname], { env: { ...process.env, NETWORKS: stage.networkFile }, stdio: "inherit" });
const { page, errors, url, close } = await openSite(8591);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name, nth = 0) => page.getByRole("button", { name, exact: true }).nth(nth).click();
const see = (text) => page.getByText(text).first().waitFor();
const balance = async (address) => formatEther(await client.readContract({ address: USDT, abi: tokenAbi, functionName: "balanceOf", args: [address] }));

const { other } = JSON.parse(fs.readFileSync(new URL("../fixtures/quotes.json", import.meta.url)));
const owner = await person("owner", { bnb: "0.05" }), payer = await person("payer", { usdt: "1000" }), stranger = await person("stranger", { bnb: "0.05" }), asked = [];
const wallet = await giveWallet(page, [owner, stranger], { chainId: 56, client }), change = async (using) => { wallet.using = using; await page.locator("#wallet").click(); await wallet.pick(); };
let shielded = ZEC, no;
await page.exposeFunction("askNoir", async (method, params = []) => {
  asked.push([method, params]);
  if (method === "zcash_requestAccounts") return { transparent: "t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs", shielded };
  if (method === "zcash_getBalance") return { transparent: "0", shielded: "1.25", spendable: "1.25" };
  if (method === "zcash_sendTransaction" && no) throw new Error(no);
  if (method === "zcash_sendTransaction") return "ab".repeat(32);
});
await page.addInitScript(() => {
  window.noirwallet = { isNoirWallet: true, version: "0", zcash: { request: ({ method, params }) => window.askNoir(method, params), on() {} } };
});

// The site is updated while somebody has it open, and the part that they go to next has another name by then.
await page.goto(url);
// The rule stays in place afterwards: taking it away while the page loads again can leave that hanging.
let missing = 0;
await page.route("**/code/**", (route) => (missing++ ? route.continue() : route.fulfill({ status: 404 })));
await page.getByRole("navigation").getByRole("link", { name: "Make a nest" }).click();
await page.getByLabel("Your shielded Zcash address").waitFor();
errors.length = 0;

// A nest, from three answers.
await page.getByLabel("Your shielded Zcash address").fill("t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs");
await see("This is a transparent address");
await press("Use my wallet");
await page.getByLabel("Put aside").fill("20");
await press("Use my wallet", 1);
await wallet.pickWrong(() => press("Use my wallet", 1));
const nest = await page.locator("#address").textContent();
assert.equal(nest, await client.readContract({ address: network.nests, abi: nestsAbi, functionName: "addressOf", args: [owner.address, 2000, ZEC] }));
wallet.forgets();
await press("Make it now");
await see("It is there.");
assert.equal(wallet.asked.filter((method) => method === "wallet_requestPermissions").length, 1, "asked for the account once more, and only after the wallet had lost it");
await shot("make");
log("a nest:", nest);

// Pay arrives.
await mined(await payer.wallet.writeContract({ address: USDT, abi: tokenAbi, functionName: "transfer", args: [nest, parseEther("100")] }));
await page.getByRole("link", { name: "Look at your nest" }).click();
await see("100 USDT arrived and waits to be split.");
await press("Split it");
await see("The egg holds 20 USDT, and can hatch now.");
assert.equal(await balance(owner.address), "80");

// Somebody else cannot act as the owner. The owner can.
await change(0);
await see("It is still");
await change(1);
await press("I am the owner");
await see("This is not the owner's wallet.");
await change(0);
await press("I am the owner");
await mined(await owner.wallet.writeContract({ address: nest, abi: nestAbi, functionName: "take", args: [parseEther("3")] })); // the egg gets smaller while the form is open
await page.getByLabel("How much of the egg, in USDT").fill("19");
await press("Take it out");
await see("The egg holds 17 USDT by now.");
await press("I am the owner");
await page.getByLabel("How much of the egg, in USDT").fill("2");
await press("Take it out");
await see("The egg holds 15 USDT");
assert.equal(await balance(owner.address), "85");
await press("I am the owner");
await press("Hatch it now");
await see(/15 USDT became 0\.0\d+ ZEC/);
await press("Ask 1Click");
await see("waiting for the USDT"); // on the real chain nobody paid
const { hatches: [{ deposit }] } = await readNest(client, nest);
assert.equal(await balance(deposit), "15");
await shot("nest");
await press("I am the owner");
await page.getByLabel("Put aside, in percent").fill("12.5");
await press("Change them");
await see("12.5%");
assert.equal((await readNest(client, nest)).share, 1250);
log("the owner took 5 USDT out, hatched 15, and changed the share");

// And back: a payment out of the savings.
await page.goto(`${url}#/spend`);
await page.getByLabel("Whom to pay").fill(stranger.address);
const [gets, sends] = [page.getByLabel("How much they get"), page.getByLabel("What you send")], filled = (name) => page.waitForFunction((name) => document.querySelector(`input[name=${name}]`).value, name);
await sends.fill("0,1"); // each amount gives the other one
await filled("amount");
const forATenth = Number(await gets.inputValue());
await gets.fill("20");
await filled("zec");
const about = Number(await sends.inputValue());
assert.ok(Math.abs(forATenth / 0.1 / (20 / about) - 1) < 0.01, `${forATenth} USDT for 0.1 ZEC, and 20 USDT for ${about}`);
await see("So the swap costs");
await press("Use NoirWallet");
await see(/You have 1\.25 ZEC there, worth [\d.]+ USDT\./);
await see("You keep");
await press("Ask for an offer");
await see("A nest pays to this address"); // the page does not let its visitor give themselves away
shielded = other; // a new address, made in the wallet
await press("Use NoirWallet");
await page.waitForFunction((address) => document.querySelector("textarea[name=back]").value === address, other);
await press("Ask for an offer");
await see(/0\.0\d+ ZEC for 20 USDT/);
await shot("spend");
// Nobody pays 1Click here, so what it says about the payment comes from this test.
let now = { status: "PENDING_DEPOSIT" };
const told = [];
await page.route("**/v0/status?*", (route) => route.fulfill({ json: now }));
await page.route("**/v0/deposit/submit", (route) => { told.push(route.request().postDataJSON()); return route.fulfill({ json: {} }); });
no = "User rejected the request";
const payIt = page.getByRole("button", { name: /^Pay 0\.0\d+ ZEC$/ });
await payIt.click();
await see(no);
no = undefined;
await payIt.click(); // the offer is still there
await see("Your ZEC is on its way.");
assert.equal(await page.getByRole("button", { name: "Ask for an offer" }).isVisible(), false, "nobody pays twice");
await shot("on-its-way");
now = { status: "PROCESSING" };
await page.reload(); // the page finds the payment again
await see("Your ZEC is there.");
await shot("swapping");
now = { status: "SUCCESS", swapDetails: { destinationChainTxHashes: [{ hash: `0x${"cd".repeat(32)}`, explorerUrl: "" }] } };
await see(/^Paid\. .* has 20 USDT/);
assert.match(await page.getByRole("link", { name: "on BNB Chain" }).getAttribute("href"), /bscscan\.com\/tx\/0xcdcd/);
await shot("paid");
const [, [{ to, amount, fundingSource }]] = asked.findLast(([method]) => method === "zcash_sendTransaction");
assert.deepEqual(told, [{ depositAddress: to, txHash: "ab".repeat(32) }]);
assert.match(to, /^t1/);
assert.ok(Number(amount) > 0.015 && Number(amount) < 0.06, amount);
assert.equal(fundingSource, "shielded");
log(`NoirWallet was asked to send ${amount} ZEC to ${to}`);
await press("Pay somebody else");
await page.getByLabel("Whom to pay").fill(stranger.address);
await gets.fill("20");
await press("Use NoirWallet");
await press("Ask for an offer");
await see("You gave this address with an earlier payment");

await page.goto(`${url}#/nest`);
await see("puts 12.5% aside"); // as its owner has changed it
await page.goto(`${url}#/nest/${payer.address}`);
await see("There is no nest at this address yet.");
assert.deepEqual(errors, []);
await close();
log("the site works, from an empty form to a payment out of the savings");
process.exit(0);
