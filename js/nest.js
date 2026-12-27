// Reading nests, for the site and for those who look after them. Only views: free nodes do not keep old logs.
import { concatHex, createPublicClient, encodeAbiParameters, fallback, getContractAddress, http, keccak256, parseAbi } from "viem";
import { bsc, bscTestnet } from "viem/chains";
import { ask, encode, USDT } from "./oneclick.js";
import networks from "./networks.json" with { type: "json" };

export { networks, USDT };
export const ZERO = "0x0000000000000000000000000000000000000000";
const DAY = 86_400, CENT = 10n ** 16n;
export const SMALLEST = 5n * 10n ** 18n, LARGEST = 1000n * 10n ** 18n;

export const nestsAbi = parseAbi([
  "function reader() view returns (address)",
  "function addressOf(address owner, uint16 share, string zec) view returns (address)",
  "function split(address owner, uint16 share, string zec) returns (address nest)",
  "function isNest(address) view returns (bool)",
  "function claimedBy(address deposit) view returns (address nest)",
  "function count() view returns (uint256)",
  "function list(uint256 from, uint256 to) view returns (address[] some)",
  "error BadSettings()", "error NoNest()", "error UsedOffer()",
]);
export const nestAbi = parseAbi([
  "struct Hatch { address deposit; uint40 time; uint256 amountIn; uint256 amountOut; }",
  "function nests() view returns (address)",
  "function owner() view returns (address)",
  "function home() view returns (address)",
  "function share() view returns (uint16)",
  "function reader() view returns (address)",
  "function zec() view returns (string)",
  "function egg() view returns (uint256)",
  "function warm() view returns (uint256)",
  "function arrived() view returns (uint256)",
  "function leastPrice() view returns (uint256)",
  "function hatches() view returns (Hatch[])",
  "function split()",
  "function hatch(bytes offer)",
  "function forward(address token)",
  "function take(uint256 amount)",
  "function change(address home, uint16 share, string zec, address reader)",
  "error NotYours()", "error BadSettings()", "error TooSoon()", "error WrongAmount()", "error WrongTime()",
  "error BadPrice(uint256 price, uint256 least)", "error UsedOffer()", "error NotSigned()", "error BadText()",
]);
export const readerAbi = parseAbi([
  "struct Terms { address deposit; uint256 amountIn; uint256 amountOut; uint256 worth; uint256 price; uint256 made; uint256 refund; }",
  "function key() view returns (bytes32)",
  "function read(bytes offer, string zec, address refundTo) view returns (Terms)",
  "error NotSigned()", "error BadText()",
]);
export const tokenAbi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function mint(address to, uint256 amount)", // the test network's play money
]);

export const chains = { 56: bsc, 97: bscTestnet };
export function connect(chainId = 56, url) {
  const transport = url ? http(url, { timeout: 60_000 }) : fallback(networks[chainId].rpc.map((each) => http(each, { timeout: 12_000 })));
  return createPublicClient({ chain: chains[chainId], transport, batch: { multicall: true }, pollingInterval: 1_000 });
}

/** The address of a nest, worked out here: whoever pays there should not have to believe the node that this page asks. */
export function nestAddress(nests, owner, share, zec) {
  const model = getContractAddress({ from: nests, nonce: 1n }); // the first thing that Nests makes
  const code = concatHex(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", model, "0x5af43d82803e903d91602b57fd5bf3"]);
  const salt = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint16" }, { type: "string" }], [owner, share, zec]));
  return getContractAddress({ opcode: "CREATE2", from: nests, salt, bytecode: code });
}

/** One nest, as it is now. `waiting` is the USDT that has arrived and is not split yet. */
export async function readNest(client, address, usdt = networks[client.chain.id].usdt) {
  const read = (functionName) => client.readContract({ address, abi: nestAbi, functionName });
  const names = ["nests", "owner", "home", "share", "reader", "zec", "egg", "warm", "arrived", "leastPrice", "hatches"];
  const [balance, ...values] = await Promise.all([
    client.readContract({ address: usdt, abi: tokenAbi, functionName: "balanceOf", args: [address] }), ...names.map(read),
  ]);
  const nest = Object.fromEntries(names.map((name, i) => [name, values[i]]));
  return { ...nest, address, waiting: balance - nest.egg, warm: Number(nest.warm), leastPrice: Number(nest.leastPrice) };
}

export async function listNests(client, nests, size = 200) {
  const count = Number(await client.readContract({ address: nests, abi: nestsAbi, functionName: "count" })), pages = [];
  for (let from = 0; from < count; from += size) pages.push(client.readContract({ address: nests, abi: nestsAbi, functionName: "list", args: [BigInt(from), BigInt(Math.min(from + size, count))] }));
  return (await Promise.all(pages)).flat();
}

/** How much of the egg a stranger can hatch now: all of it, up to the daily limit, in whole cents. */
export function due({ egg, warm }, now) {
  if (!warm || now < warm) return 0n;
  const most = egg < LARGEST ? egg : LARGEST;
  return most - (most % CENT);
}

/** An offer of 1Click's for this nest, and what the nest's reader makes of it. */
export async function offerFor(client, { zec, home, reader }, amount) {
  const answer = await ask({ amount, zec, home }), offer = encode(answer);
  const terms = await client.readContract({ address: reader, abi: readerAbi, functionName: "read", args: [offer, zec, home] });
  return { answer, offer, price: Number(terms.price), worth: Number(terms.worth) };
}

/** When the least price that strangers have to reach falls next. */
export const nextStep = (warm, now) => (now < warm ? warm : now + 600 - ((now - warm) % 600));
export { DAY };
