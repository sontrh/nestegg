import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { isAddressEqual, parseEther } from "viem";
import { due, nestAddress, nextStep } from "../../js/nest.js";
import { inWords } from "../../js/oneclick.js";
import { open, receivers, same, trouble } from "../../js/zec.js";
import { Garden } from "../../web/engine.js";
import { write } from "../support/address.mjs";

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const artifact = (file, name = file) => read(`../../out/${file}.sol/${name}.json`);
const code = { reader: artifact("OneClick").bytecode.object, nests: artifact("Nests").bytecode.object, playMoney: artifact("Coop", "PlayMoney").deployedBytecode.object };

test("Zcash addresses, from the test vectors of its specification", () => {
  for (const [address, kinds] of read("../fixtures/addresses.json")) {
    assert.deepEqual(receivers(address).sort(), [...kinds].sort());
    assert.equal(trouble(address) === undefined, kinds.includes("orchard"), address);
    // One wrong letter anywhere
    for (const at of [3, 50, address.length - 1]) {
      const wrong = address.slice(0, at) + (address[at] === "q" ? "p" : "q") + address.slice(at + 1);
      assert.match(trouble(wrong), /not a complete Zcash address/);
    }
  }
  const [[one], [other]] = read("../fixtures/addresses.json");
  assert.ok(same(one, one) && !same(one, other) && !same(one, "") && same("nonsense", "nonsense"));
  assert.match(trouble("t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs"), /transparent/);
  assert.match(trouble("zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9slya"), /older kind/);
  assert.match(trouble("utest1abc"), /test network/);
  assert.match(trouble(""), /not a complete/);
});

test("what a payment out of the savings costs", () => {
  // 1Click says what both sides are worth in dollars. A USDT is not quite one of those.
  const { zec, usdt, worth, cost, price } = inWords({ amountIn: "622042", amountOut: "5000000000000000000", amountInUsd: "5.0868106592", amountOutUsd: "4.99565" });
  assert.deepEqual([zec, usdt, worth.toFixed(4), cost.toFixed(4), price.toFixed(2)], [0.00622042, 5, "5.0912", "0.0912", "818.47"]);
  assert.equal(inWords({ amountIn: "1", amountOut: "12340000000000000000", amountInUsd: "1", amountOutUsd: "1" }).usdt, 12.34);
});

test("one address, written in two ways", () => {
  const [address] = read("../fixtures/addresses.json").find(([, kinds]) => kinds.join() === "sapling,orchard");
  const orchardOnly = write(open(address).filter(([kind]) => kind === "orchard"));
  assert.notEqual(orchardOnly, address);
  assert.deepEqual(receivers(orchardOnly), ["orchard"]);
  assert.ok(same(address, orchardOnly) && same(orchardOnly, address));
});

test("the page and the contract agree on where a nest will be", async () => {
  const garden = await Garden.open(code, 1_800_000_000), [[zec]] = read("../fixtures/addresses.json");
  for (const [owner, share] of [["0x" + "11".repeat(20), 1000], ["0x52908400098527886E0F7030069857D2E4169EE7", 1], ["0x" + "ab".repeat(20), 10_000]]) {
    const here = nestAddress(garden.nests, owner, share, zec);
    assert.ok(isAddressEqual(here, await garden.read(garden.nests, "addressOf", owner, share, zec)));
    await garden.call(garden.nests, "split", [owner, share, zec]);
    assert.ok(await garden.read(garden.nests, "isNest", here));
  }
});

test("a real offer goes through the page's own chain, and only for its own addresses", async () => {
  const { zec, home, twenty: { offer, out, made, refund } } = read("../fixtures/quotes.json"), garden = await Garden.open(code, 1_800_000_000);
  const terms = await garden.read(garden.reader, "read", offer, zec, home);
  assert.deepEqual([terms.amountIn, terms.amountOut, Number(terms.made), Number(terms.refund)], [parseEther("20"), BigInt(out), made, refund]);
  await assert.rejects(garden.read(garden.reader, "read", offer, zec.replace("u1", "u2"), home), /NotSigned/);
  await assert.rejects(garden.read(garden.reader, "read", offer, zec, "0x" + "12".repeat(20)), /NotSigned/);
});

test("what a stranger can hatch, and when", () => {
  const at = (egg, warm, now) => due({ egg: parseEther(egg), warm }, now);
  assert.equal(at("50", 0, 100), 0n);
  assert.equal(at("50", 101, 100), 0n);
  assert.equal(at("50.129", 100, 100), parseEther("50.12"));
  assert.equal(at("4321", 100, 100), parseEther("1000"));
  assert.deepEqual([90, 100, 101, 699, 700].map((now) => nextStep(100, now)), [100, 700, 700, 700, 1300]);
});
