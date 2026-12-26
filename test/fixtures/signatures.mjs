// Writes signatures.json: Google's Wycheproof collection, and signatures by Node, as flat lists that Solidity can read.
import { createHash, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const here = (name) => new URL(name, import.meta.url);
const hex = (bytes) => '0x' + Buffer.from(bytes).toString('hex');

// Wycheproof calls some signatures "acceptable": it depends on how strict one is. There we do as OpenSSL does.
const openssl = (t, der) => verify(null, Buffer.from(t.msg, 'hex'), createPublicKey({ key: Buffer.from(der, 'hex'), format: 'der', type: 'spki' }), Buffer.from(t.sig, 'hex'));

const rows = [];
let odd = 0;
for (const group of JSON.parse(readFileSync(here('wycheproof.json'))).testGroups)
  for (const t of group.tests) {
    if (t.sig.length !== 128) { odd++; continue; } // not 64 bytes: our function cannot even be asked
    const good = openssl(t, group.publicKeyDer);
    if (t.result !== 'acceptable' && good !== (t.result === 'valid')) throw new Error(`OpenSSL disagrees with number ${t.tcId}`);
    rows.push({ key: '0x' + group.publicKey.pk, r: '0x' + t.sig.slice(0, 64), s: '0x' + t.sig.slice(64), message: '0x' + t.msg, good });
  }
for (let i = 0; i < 100; i++) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const message = randomBytes(i < 50 ? i : i * 3);
  const sig = sign(null, message, privateKey);
  rows.push({ key: hex(publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)), r: hex(sig.subarray(0, 32)), s: hex(sig.subarray(32)), message: hex(message), good: true });
}
const lists = Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows.map((row) => row[k])]));
const texts = [0, 1, 55, 110, 111, 112, 113, 127, 128, 129, 239, 240, 241, 1000].map((n) => randomBytes(n));
writeFileSync(here('signatures.json'), JSON.stringify({ ...lists, texts: texts.map(hex), hashes: texts.map((t) => hex(createHash('sha512').update(t).digest())) }, null, 1) + '\n');
console.log(rows.length, 'signatures,', rows.filter((r) => !r.good).length, 'of them bad;', odd, 'left out because of their length');
