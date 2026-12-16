// End-to-end run of the web app's own client (src/lib/vault.ts + src/lib/pq.ts) on Stellar TESTNET,
// against the v2 factory (several heirs + sealed letters). Fresh TEST WALLETS, testnet only.
// Run: npx tsx scripts/web-e2e.ts
import { Keypair } from '@stellar/stellar-sdk';
import { writeFileSync } from 'node:fs';
import * as v from '../src/lib/vault';
import { generateKeypair, kitKeys, newHeirKit, openLetter, sealLetter, toHex, fromHex } from '../src/lib/pq';
import { CONTRACTS, TIMER, txLink } from '../src/lib/config';

type Row = { step: string; hash: string; fee: number; bytes: number };
const rows: Row[] = [];
const checks: string[] = [];
const log = (step: string, r: v.TxResult) => { rows.push({ step, hash: r.hash, fee: r.feeCharged, bytes: r.envelopeBytes }); console.log(step.padEnd(40), txLink(r.hash), r.feeCharged, r.envelopeBytes); };
const check = (s: string) => { checks.push(s); console.log('CHECK', s); };
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const XLM = 10_000_000n;

const userKp = Keypair.random(), heirPayerKp = Keypair.random(), pay0 = Keypair.random(), pay1 = Keypair.random();
const user = v.testPayer(userKp.secret()), heirPayer = v.testPayer(heirPayerKp.secret());
for (const a of [user.address, heirPayer.address, pay0.publicKey(), pay1.publicKey()]) await v.friendbot(a);
console.log('TEST WALLETS user', user.address, 'heir fee payer', heirPayer.address, 'payouts', pay0.publicKey(), pay1.publicKey());

const owner = generateKeypair();
// 1. one tap: create (no heirs yet, demo 120 s timer) + move 100 XLM
const c = await v.createVault(user, owner, [], TIMER.demo, true, [[CONTRACTS.xlm, 100n * XLM]]);
log('create + one-tap move (100 XLM)', c);
const vault = c.vault; console.log('vault', vault);

// 2. set_heirs: 2 heirs 60/40, each with an ML-DSA-65 + ML-KEM-768 heir kit
const kits = [newHeirKit('Heir A'), newHeirKit('Heir B')];
const keys = kits.map(kitKeys);
const heirs: v.HeirIn[] = [
  { pk: keys[0].dsa.publicKey, payout: pay0.publicKey(), bps: 6000, kemPk: keys[0].kem.publicKey },
  { pk: keys[1].dsa.publicKey, payout: pay1.publicKey(), bps: 4000, kemPk: keys[1].kem.publicKey },
];
let st = await v.vaultState(vault);
const local = toHex(v.digest(vault, st.nonce, 'set_heirs', v.actionArgs.set_heirs(heirs)));
const onchain = toHex(await v.chainDigest(vault, 'set_heirs', v.actionArgs.set_heirs(heirs)));
if (local !== onchain) throw new Error('set_heirs digest mismatch');
check(`set_heirs digest matches vault.digest() on chain (${local.slice(0, 16)}…)`);
log('set_heirs (2 heirs 60/40 + KEM keys)', await v.setHeirs(user, vault, owner, heirs));
const back = await v.vaultHeirs(vault);
check(`heirs() reads back ${back.length} heirs, bps ${back.map((h) => h.bps).join('/')}, kem_pk ${back.map((h) => (h.kem_pk ? h.kem_pk.length : 0)).join('/')} bytes`);

// 3. set_letter for heir 1 (sealed in the client with ML-KEM-768 + AES-256-GCM)
const letterText = 'TEST letter for Heir B (testnet demo). The seed phrase is not here; this is only a demo.';
const blob = await sealLetter(fromHex(toHex(back[1].kem_pk!)), letterText);
log(`set_letter heir 1 (${blob.length} B sealed)`, await v.setLetter(user, vault, owner, 1, blob));

// 4. check_in
log('check_in', await v.checkIn(user, vault, owner));

// 5. open_claim by heir 1, paid by a separate fee payer
log('open_claim (heir 1)', await v.openClaim(heirPayer, vault, keys[1].dsa, 1));

// 6. early finish must fail
try { await v.finishClaim(heirPayer, vault, keys[1].dsa, 1, [CONTRACTS.xlm]); throw new Error('ERROR: early finish passed'); }
catch (e) { const m = (e as Error).message; if (m.startsWith('ERROR')) throw e; check(`early finish_claim rejected: "${m}"`); }

// 7. wait for the demo timer
st = await v.vaultState(vault);
const wait = Number(st.deadline) - Math.floor(Date.now() / 1000) + 10;
console.log('waiting', wait, 's for the demo timer'); await sleep(Math.max(wait, 0));
for (let i = 0; i < 12 && !(await v.vaultState(vault)).claimable; i++) await sleep(10);

// 8. finish_claim: split payout
const before = await Promise.all([v.tokenBalance(CONTRACTS.xlm, pay0.publicKey()), v.tokenBalance(CONTRACTS.xlm, pay1.publicKey())]);
const vaultBal = await v.tokenBalance(CONTRACTS.xlm, vault);
const tokens = await v.heldTokens(vault);
log('finish_claim (2-heir split, vault closes)', await v.finishClaim(heirPayer, vault, keys[1].dsa, 1, tokens));
const after = await Promise.all([v.tokenBalance(CONTRACTS.xlm, pay0.publicKey()), v.tokenBalance(CONTRACTS.xlm, pay1.publicKey())]);
const got = after.map((a, i) => a - before[i]);
const want0 = (vaultBal * 6000n) / 10000n, want1 = vaultBal - want0;
if (got[0] !== want0 || got[1] !== want1) throw new Error(`split mismatch: got ${got} want ${want0},${want1}`);
check(`split of ${v.fromStroops(vaultBal)} XLM: heir 0 got ${v.fromStroops(got[0])} (60%), heir 1 got ${v.fromStroops(got[1])} (40%)`);
st = await v.vaultState(vault);
check(`vault closed = ${st.closed}, vault XLM left = ${v.fromStroops(await v.tokenBalance(CONTRACTS.xlm, vault))}`);

// 9. heir reads the letter from chain and opens it with their ML-KEM secret
const stored = await v.readLetter(vault, 1);
const opened = await openLetter(keys[1].kem.secretKey, stored!);
if (opened !== letterText) throw new Error('letter round trip failed');
check(`letter(1) read from chain (${stored!.length} B) and decrypted with heir 1's ML-KEM-768 key`);
try { await openLetter(keys[0].kem.secretKey, stored!); throw new Error('ERROR: wrong key opened letter'); }
catch (e) { if ((e as Error).message.startsWith('ERROR')) throw e; check('heir 0 key cannot open heir 1 letter'); }

writeFileSync('scripts/web-e2e-out.json', JSON.stringify({
  factory: CONTRACTS.factory, vault, user: user.address, heirPayer: heirPayer.address,
  payouts: [pay0.publicKey(), pay1.publicKey()], rows, checks, at: new Date().toISOString(),
}, null, 2));
console.log('DONE');
