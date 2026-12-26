// The practice page, played in a real browser from the first payday to the last page, with live offers from 1Click.
// Build the site first. SHOTS=folder saves pictures.
import assert from "node:assert/strict";
import { openSite } from "./browser.mjs";

const { page, errors, url, close } = await openSite();
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name) => page.getByRole("button", { name, exact: true }).click();
const see = (text) => page.getByText(text).first().waitFor();

await page.goto(url);
await see("Whoever pays you can see what you have");
await shot("home");
await page.getByRole("link", { name: "Practice, without money" }).click();
await see("This nest is an address on BNB Chain.");
await shot("practice");

// 10% of 500 USDT
await press("Get paid 500 USDT");
await see("450 USDT went on to your wallet. The egg holds 50 USDT now.");
await press("Get paid 100 USDT");
await see("90 USDT went on to your wallet. The egg holds 60 USDT now.");
await shot("payday");

// Nothing that the fox tries works, and each for its own reason.
await press("Next page");
const tricks = page.locator(".tricks li"), reasons = [/1Click has not signed this/, /1Click has not signed this/, /The price is too low: 9[5-6]\S*% of the market, and the nest wants 97%/, /1Click has not signed this/, /The offer is too old/, /Only the owner/];
assert.equal(await tricks.count(), reasons.length);
for (const [i, reason] of reasons.entries()) {
  await tricks.nth(i).getByRole("button").click();
  await tricks.nth(i).locator("[data-outcome]").waitFor();
  assert.match(await tricks.nth(i).locator(".refused").textContent(), reason);
}
await shot("fox");
await press("Next page");

// An honest offer does.
await press("Ask for an offer");
await see("1Click offers");
await press("Give it to the nest");
await page.waitForTimeout(3500);
await shot("hatching");
await see("On the real chain the ZEC now arrives");
await press("Bring the same offer again");
await see("Refused. The egg is not due.");
await shot("hatched");
await press("Next page");
for (const name of ["Pay a friend", "Buy a book", "Move some to another account of yours"]) await press(name);
await see("Can whoever paid you tell what you have left?");
assert.equal(await page.locator(".seen").first().locator("li").count(), 6);
await shot("mist");

assert.deepEqual(errors, []);
await close();
console.log("the practice works, from the first payday to the last page");
