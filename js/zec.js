// Zcash addresses, as far as somebody who sends there needs to know them: ZIP 316 and ZIP 173.
import { blake2b } from "@noble/hashes/blake2.js";
import { bech32m } from "@scure/base";

const KINDS = { 0: "transparent", 1: "transparent", 2: "sapling", 3: "orchard" };
const text = (string) => new TextEncoder().encode(string);
const xor = (a, b) => a.map((byte, i) => byte ^ b[i]);

/** The scrambling of ZIP 316 (F4Jumble), undone: it makes sure that a changed address is not almost right. */
function unscramble(bytes) {
  const half = Math.min(64, bytes.length >> 1), rest = bytes.length - half;
  const H = (i, u) => blake2b(u, { dkLen: half, personalization: Uint8Array.of(...text("UA_F4Jumble_H"), i, 0, 0) });
  const G = (i, u) => {
    const parts = Array.from({ length: Math.ceil(rest / 64) }, (_, j) => blake2b(u, { dkLen: 64, personalization: Uint8Array.of(...text("UA_F4Jumble_G"), i, j & 255, j >> 8) }));
    return Uint8Array.from(parts.flatMap((part) => [...part])).subarray(0, rest);
  };
  let left = bytes.slice(0, half), right = bytes.slice(half);
  left = xor(left, H(1, right));
  right = xor(right, G(1, left));
  left = xor(left, H(0, right));
  right = xor(right, G(0, left));
  return Uint8Array.from([...left, ...right]);
}

/** What is inside a unified address: the kinds of receivers, and their bytes. Throws if it is not one. */
export function open(address) {
  const { prefix, words } = bech32m.decode(address, false), raw = unscramble(bech32m.fromWords(words));
  const end = raw.length - 16, padding = Uint8Array.from([...text(prefix), ...new Uint8Array(16 - prefix.length)]);
  if (prefix !== "u" || raw.subarray(end).some((byte, i) => byte !== padding[i])) throw new Error("not a unified address");
  const found = [];
  for (let at = 0; at < end; at += 2 + raw[at + 1]) found.push([KINDS[raw[at]] ?? "other", raw.slice(at + 2, at + 2 + raw[at + 1])]);
  return found;
}
export const receivers = (address) => open(address).map(([kind]) => kind);

/** Whether a payment to one address and one to the other end up at the same place: an address can be written in more than one way. */
export function same(one, other) {
  try {
    const there = open(other);
    return open(one).some(([kind, bytes]) => there.some((each) => each[0] === kind && each[1].join() === bytes.join()));
  } catch {
    return one === other;
  }
}

/** Says what is wrong with an address for savings, or nothing if it is fine. */
export function trouble(address) {
  if (/^t[13]/.test(address)) return "This is a transparent address: everybody could watch your savings. Use a shielded one. It begins with u1.";
  if (/^zs1/.test(address)) return "This is an older kind of shielded address, and the swap service cannot pay to it. Use one that begins with u1.";
  if (/^(utest|tm|ztestsapling)/.test(address)) return "This address is for Zcash's test network.";
  try {
    if (!receivers(address).includes("orchard")) return "This address cannot receive shielded ZEC of today's kind. Update your wallet, and take a new address from it.";
  } catch {
    return "This is not a complete Zcash address. It begins with u1, and is long.";
  }
}
