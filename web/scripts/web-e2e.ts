// End-to-end run of the web app's own client (src/lib/vault.ts) on Stellar testnet.
// Uses freshly generated TEST WALLETS (testnet only, never real funds).
import { Keypair } from '@stellar/stellar-sdk';
import { writeFileSync } from 'node:fs';
import * as v from '../src/lib/vault';
import { generateKeypair } from '../src/lib/pq';
import { CONTRACTS, TIMER, txLink } from '../src/lib/config';

const rows: { step: string; hash: string; fee: number; bytes: number }[] = [];
const log = (step: string, r: v.TxResult) => { rows.push({ step, hash: r.hash, fee: r.feeCharged, bytes: r.envelopeBytes }); console.log(step, txLink(r.hash), r.feeCharged, r.envelopeBytes); };
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

const userKp = Keypair.random(), heirKp = Keypair.random(), dest = Keypair.random();
const user = v.testPayer(userKp.secret()), heirPayer = v.testPayer(heirKp.secret());
await Promise.all([v.friendbot(user.address), v.friendbot(heirPayer.address), v.friendbot(dest.publicKey())]);
console.log('TEST WALLETS user', user.address, 'heir payer', heirPayer.address);

const owner = generateKeypair(), heir = generateKeypair();
const c = await v.createVault(user, owner, heir.publicKey, TIMER.demo, true, [[CONTRACTS.xlm, 100n * 10_000_000n]]);
log('create + one-tap move (100 XLM)', c);
const vault = c.vault; console.log('vault', vault);
log('move_funds (top-up 10 XLM)', await v.moveFunds(user, [[CONTRACTS.xlm, 10n * 10_000_000n]]));
log('check_in', await v.checkIn(user, vault, owner));
log('spend 5 XLM', await v.spend(user, vault, owner, CONTRACTS.xlm, dest.publicKey(), 5n * 10_000_000n));
// wrong key must fail
try { await v.checkIn(user, vault, heir); console.log('ERROR: heir key passed as owner'); process.exit(1); }
catch (e) { console.log('heir-as-owner rejected:', (e as Error).message); }
log('open_claim (heir)', await v.openClaim(heirPayer, vault, heir));
try { await v.finishClaim(heirPayer, vault, heir); console.log('ERROR: early finish passed'); process.exit(1); }
catch (e) { console.log('early finish rejected:', (e as Error).message); }
let st = await v.vaultState(vault);
const wait = Number(st.deadline) - Math.floor(Date.now() / 1000) + 15;
console.log('waiting', wait, 's for timer'); await sleep(Math.max(wait, 0));
log('finish_claim (heir)', await v.finishClaim(heirPayer, vault, heir));
log('spend 1 XLM (heir now owner)', await v.spend(heirPayer, vault, heir, CONTRACTS.xlm, dest.publicKey(), 10_000_000n));
st = await v.vaultState(vault);
const bal = await v.tokenBalance(CONTRACTS.xlm, vault);
console.log('final: heir slot', st.heir_key_hash ?? 'none', 'balance', v.fromStroops(bal), 'XLM');
writeFileSync('scripts/web-e2e-out.json', JSON.stringify({ vault, user: user.address, heirPayer: heirPayer.address, rows, finalXlm: v.fromStroops(bal) }, null, 2));
