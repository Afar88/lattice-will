// Checks the web client's digest encoding against the pinned vectors in docs/INTERFACE.md (v2).
// Run: npx tsx scripts/check-digests.ts
import { actionArgs, digest } from '../src/lib/vault';
import { toHex } from '../src/lib/pq';

const VAULT = 'CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN';
const heirs = [
  { pk: new Uint8Array(1952).fill(1), payout: 'GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN', bps: 6000, kemPk: new Uint8Array(1184).fill(2) },
  { pk: new Uint8Array(1952).fill(3), payout: 'GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R', bps: 4000 },
];
const cases: [string, Uint8Array, string][] = [
  ['set_per', digest(VAULT, 5, 'set_per', actionArgs.set_per(600)), '86f59da0339a9825c868e1d3a161e13c4ec0a58b0ccff665373309883503a0dd'],
  ['set_heirs', digest(VAULT, 7, 'set_heirs', actionArgs.set_heirs(heirs)), 'ff4bce82cdf8c9a1a68c9f13f0166563e7bd3b2a20e3ad38f23247b9bebb81ce'],
  ['set_letter', digest(VAULT, 8, 'set_letter', actionArgs.set_letter(1, new Uint8Array(2048).fill(0x2a))), 'b5cc6f2f5ab80f5f7a5b4ba2db77aed7b010d26d658bc4ffdd6461b7fb9a6c85'],
];
let bad = 0;
for (const [name, got, want] of cases) {
  const ok = toHex(got) === want;
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(10)} ${toHex(got)}`);
}
process.exit(bad ? 1 : 0);
