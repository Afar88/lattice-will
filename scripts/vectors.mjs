// Prints the pinned digest vectors checked by contracts/vault/src/test.rs.
import { digest, actionArgs } from './lib/lattice.mjs';

const VAULT = 'CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN';
const hex = (u8) => Buffer.from(u8).toString('hex');
const heirs = [
  { pk: new Uint8Array(1952).fill(1), payout: 'GAQPWZJ7LRCLDGEWRKXFOFPPDT3G3QN2O2RE76C4BMD2KVV3HKGBACUN', bps: 6000, kemPk: new Uint8Array(1184).fill(2) },
  { pk: new Uint8Array(1952).fill(3), payout: 'GBQBCJLFXTGAFJD5HK7F2J43NCKM6FSZGLVPVQB6UGJH3ERASUUIZW7R', bps: 4000 },
];

console.log('set_per  ', hex(digest(VAULT, 5, 'set_per', actionArgs.set_per(600))));
console.log('set_heirs', hex(digest(VAULT, 7, 'set_heirs', actionArgs.set_heirs(heirs))));
console.log('set_letter', hex(digest(VAULT, 8, 'set_letter', actionArgs.set_letter(1, new Uint8Array(2048).fill(0x2a)))));
