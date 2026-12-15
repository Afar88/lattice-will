// Tests for heir-kit passphrase locking and the 24-word recovery phrase (src/lib/pq.ts).
// Offline checks always run. With --testnet it also makes a fresh TEST WALLET vault on Stellar
// testnet and signs a check_in with a key restored from its 24 words. Testnet only.
// Run: npx tsx scripts/kit-and-words-test.ts [--testnet]
import assert from 'node:assert/strict';
import { Keypair } from '@stellar/stellar-sdk';
import {
  decryptKey, encryptKey, keypairFromWords, kitKeys, lockKit, newHeirKit, newRecoveryWords, parseKit, toHex, unlockKit,
} from '../src/lib/pq';

const ok = (s: string) => console.log('PASS', s);

// ---- heir kits ----
const kit = { ...newHeirKit('Heir A'), testPayoutSecret: Keypair.random().secret() };
const want = kitKeys(kit);
const locked = parseKit(JSON.stringify(await lockKit(kit, 'tell-them-separately')));
assert.ok(locked.locked && !locked.mlDsaSeed && !locked.mlKemSeed && !locked.testPayoutSecret, 'locked kit must not hold secrets');
assert.equal(locked.publicKey, kit.publicKey);
assert.throws(() => kitKeys(locked), /locked/);
ok('locked kit file holds no plain secret keys, keeps public keys');
const opened = await unlockKit(locked, 'tell-them-separately');
const got = kitKeys(opened);
assert.equal(toHex(got.dsa.secretKey), toHex(want.dsa.secretKey));
assert.equal(toHex(got.kem.secretKey), toHex(want.kem.secretKey));
assert.equal(opened.testPayoutSecret, kit.testPayoutSecret);
ok('locked kit round-trips with the right passphrase (ML-DSA + ML-KEM keys identical)');
await assert.rejects(unlockKit(locked, 'wrong'), /^Error: Wrong passphrase\.$/);
ok('wrong passphrase -> "Wrong passphrase."');
const plain = parseKit(JSON.stringify(kit));
assert.equal(toHex(kitKeys(plain).dsa.publicKey), kit.publicKey);
ok('unlocked (old-style) kit still loads');

// ---- 24 words ----
const words = newRecoveryWords();
assert.equal(words.split(' ').length, 24);
const a = keypairFromWords(words), b = keypairFromWords(`  ${words.toUpperCase().replace(/ /g, '   ')}\n`);
assert.equal(toHex(a.publicKey), toHex(b.publicKey));
assert.equal(toHex(a.secretKey), toHex(b.secretKey));
ok(`same 24 words -> same ML-DSA-65 public key twice (${toHex(a.publicKey).slice(0, 16)}…)`);
const list = words.split(' ');
// Swap word 4 for another valid word; a few swaps can still pass the 8-bit checksum by chance, so use the first that does not.
let swapped = '';
for (const w of ['abandon', 'ability', 'able', 'about', 'above']) {
  const t = [...list]; if (t[3] === w) continue; t[3] = w;
  try { keypairFromWords(t.join(' ')); } catch (e) { assert.match((e as Error).message, /don't check out/); swapped = w; break; }
}
assert.ok(swapped, 'no swapped word failed the checksum');
ok('one wrong word rejected by the BIP-39 checksum');
assert.throws(() => keypairFromWords([...list.slice(0, 23), 'notaword'].join(' ')), /not one of the recovery words/);
assert.throws(() => keypairFromWords(list.slice(0, 23).join(' ')), /all 24 words/);
ok('unknown word and short phrase rejected');
// restore flow: words -> new passphrase -> stored key unlocks to the same keypair
const restored = await decryptKey(await encryptKey('owner', keypairFromWords(words), 'new-passphrase'), 'new-passphrase');
assert.equal(toHex(restored.publicKey), toHex(a.publicKey));
ok('restore with a new passphrase unlocks to the same key');

if (process.argv.includes('--testnet')) {
  const v = await import('../src/lib/vault');
  const { CONTRACTS, TIMER, txLink } = await import('../src/lib/config');
  const wallet = Keypair.random();
  const payer = v.testPayer(wallet.secret());
  await v.friendbot(payer.address);
  console.log('TEST WALLET', payer.address);
  const made = keypairFromWords(words); // key as made on "device 1"
  const c = await v.createVault(payer, made, [], TIMER.demo, true, [[CONTRACTS.xlm, 20n * 10_000_000n]]);
  console.log('create vault', c.vault, txLink(c.hash));
  const onDevice2 = await decryptKey(await encryptKey('owner', keypairFromWords(words), 'device-2-pass'), 'device-2-pass');
  const r = await v.checkIn(payer, c.vault, onDevice2);
  console.log('check_in signed by key restored from words', txLink(r.hash), 'fee', r.feeCharged);
  ok(`testnet check_in with restored key succeeded: ${r.hash}`);
}
