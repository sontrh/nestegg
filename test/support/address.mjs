// Writing Zcash addresses. Only tests need it: Nestegg itself reads them. ZIP 316, the other way round.
import { blake2b } from "@noble/hashes/blake2.js";
import { bech32m } from "@scure/base";

const TYPES = { sapling: 2, orchard: 3 };
const text = (string) => new TextEncoder().encode(string);

function scramble(bytes) {
  const half = Math.min(64, bytes.length >> 1), a = bytes.slice(0, half), b = bytes.slice(half);
  const hash = (name, i, j, length, input) => blake2b(input, { dkLen: length, personalization: Uint8Array.of(...text(`UA_F4Jumble_${name}`), i, j & 255, j >> 8) });
  const stream = (i, input) => Array.from({ length: Math.ceil(b.length / 64) }, (_, j) => [...hash("G", i, j, 64, input)]).flat();
  const mix = (target, mask) => target.forEach((byte, i) => { target[i] = byte ^ mask[i]; });
  mix(b, stream(0, a));
  mix(a, hash("H", 0, 0, half, b));
  mix(b, stream(1, a));
  mix(a, hash("H", 1, 0, half, b));
  return Uint8Array.of(...a, ...b);
}

/** A unified address with these receivers: [["orchard", bytes], …] */
export function write(receivers) {
  const raw = receivers.flatMap(([kind, bytes]) => [TYPES[kind], bytes.length, ...bytes]);
  return bech32m.encode("u", bech32m.toWords(scramble(Uint8Array.of(...raw, ...text("u"), ...new Uint8Array(15)))), false);
}
