// End-to-end run on Stellar TESTNET with freshly generated TEST WALLETS.
// Exercises every vault/factory function and records real fees and sizes.
//   Vault A: one heir at 100% -> takeover, then key rotation.
//   Vault B: three heirs with ML-KEM keys, a sealed ~2 KB letter, split payout.
// Usage: node e2e.mjs [factoryId] [probeId]
import { writeFileSync, mkdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  CONTEXT, HORIZON_URL, NETWORK, USDC_ISSUER, USDC_SAC, XLM_SAC, actionArgs, digest, invoke, keyHash, newMlKey,
  signDigest, simulateView, sv, vaultState,
} from './lib/lattice.mjs';

const FACTORY = process.argv[2] ?? 'CAC5TQQWYHAF6FVJVTJGHCFIKAYCEHBS7QBGVZZIIVMXJ2RQSAALGYH3';
const PROBE = process.argv[3];
const DEMO = 120;
const XLM = 10_000_000n;
const horizon = new Horizon.Server(HORIZON_URL);
const USDC = new Asset('USDC', USDC_ISSUER);
const hex = (u) => Buffer.from(u).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const log = (step, r, extra = {}) => {
  rows.push({ step, hash: r.hash, feeCharged: r.feeCharged, envelopeBytes: r.envelopeBytes, ...extra });
  console.log(`${step.padEnd(34)} ${r.hash} fee=${r.feeCharged} env=${r.envelopeBytes}B`);
};

async function friendbot(pk) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${pk}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
}

async function classic(kp, ops) {
  const acct = await horizon.loadAccount(kp.publicKey());
  const b = new TransactionBuilder(acct, { fee: '1000', networkPassphrase: NETWORK });
  ops.forEach((o) => b.addOperation(o));
  const tx = b.setTimeout(60).build();
  tx.sign(kp);
  const res = await horizon.submitTransaction(tx);
  return { hash: res.hash, feeCharged: Number(res.fee_charged ?? (await horizon.transactions().transaction(res.hash).call()).fee_charged), envelopeBytes: Buffer.from(tx.toXDR(), 'base64').length };
}

const buyUsdc = (kp) => [
  Operation.changeTrust({ asset: USDC }),
  Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '100', destination: kp.publicKey(), destAsset: USDC, destMin: '0.0000001', path: [] }),
];
const usdcUnits = async (kp) => {
  const bal = (await horizon.loadAccount(kp.publicKey())).balances.find((b) => b.asset_code === 'USDC').balance;
  return BigInt(Math.round(Number(bal) * 1e7));
};
const balance = (token, who) => simulateView(token, 'balance', [sv.addr(who)]);

// Sealed letter, example format: kem_ct(1088) || iv(12) || AES-256-GCM(ct+tag).
async function seal(kemPk, text) {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(kemPk);
  const key = await webcrypto.subtle.importKey('raw', sharedSecret, 'AES-GCM', false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  return Uint8Array.from([...cipherText, ...iv, ...ct]);
}
async function unseal(kemSk, blob) {
  const ss = ml_kem768.decapsulate(blob.slice(0, 1088), kemSk);
  const key = await webcrypto.subtle.importKey('raw', ss, 'AES-GCM', false, ['decrypt']);
  const pt = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.slice(1088, 1100) }, key, blob.slice(1100));
  return new TextDecoder().decode(pt);
}

// ---- TEST WALLETS (testnet only, never reuse) -------------------------------
const userA = Keypair.random();
const userB = Keypair.random();
const heirPayer = Keypair.random();
const payouts = [Keypair.random(), Keypair.random(), Keypair.random()];
const ownerA = newMlKey();
const ownerB = newMlKey();
const heirA = newMlKey();
const owner2 = newMlKey();
const heirsB = [newMlKey(), newMlKey(), newMlKey()];
const kemsB = heirsB.map(() => ml_kem768.keygen());
for (const kp of [userA, userB, heirPayer, ...payouts]) await friendbot(kp.publicKey());
mkdirSync('out', { recursive: true });
writeFileSync('out/test-wallets.secret.json', JSON.stringify({
  label: 'TEST WALLETS - Stellar testnet only. Not for real funds.',
  userA: { publicKey: userA.publicKey(), secret: userA.secret() },
  userB: { publicKey: userB.publicKey(), secret: userB.secret() },
  heirFeePayer: { publicKey: heirPayer.publicKey(), secret: heirPayer.secret() },
  payouts: payouts.map((p) => ({ publicKey: p.publicKey(), secret: p.secret() })),
  mlDsaSeeds: { ownerA: hex(ownerA.seed), ownerB: hex(ownerB.seed), heirA: hex(heirA.seed), rotatedOwner: hex(owner2.seed), heirsB: heirsB.map((k) => hex(k.seed)) },
  mlKemSecretKeys: kemsB.map((k) => hex(k.secretKey)),
}, null, 2));
console.log('TEST userA:', userA.publicKey(), 'userB:', userB.publicKey(), 'heir fee payer:', heirPayer.publicKey());

// Real testnet USDC via the SDEX; payout wallets need a USDC trustline.
log('classic: trustline+buy USDC', await classic(userA, buyUsdc(userA)));
await classic(userB, buyUsdc(userB));
for (const p of payouts) await classic(p, [Operation.changeTrust({ asset: USDC })]);
const usdcA = await usdcUnits(userA);
const usdcB = await usdcUnits(userB);

const as = (kp) => ({ source: kp.publicKey(), signer: kp });
const hs = as(heirPayer);
function vaultOps(vault, payer) {
  const call = (method, args, who = payer) => invoke({ contractId: vault, method, args, ...who });
  async function sig(key, action, args) {
    const { nonce } = await vaultState(vault);
    const d = digest(vault, nonce, action, args);
    const view = await simulateView(vault, 'digest', [sv.sym(action), sv.vec(args)]);
    if (hex(view) !== hex(d)) throw new Error(`digest mismatch for ${action}`);
    return sv.bytes(signDigest(key.secretKey, d));
  }
  async function waitClaimable() {
    for (;;) {
      if ((await vaultState(vault)).claimable) return;
      await sleep(10_000);
    }
  }
  return { call, sig, waitClaimable };
}
async function create(user, owner, heirs, assets) {
  const vault = await simulateView(FACTORY, 'vault_address', [sv.addr(user.publicKey())]);
  const initSig = signDigest(owner.secretKey, digest(vault, 0, 'init', actionArgs.init(owner.publicKey, heirs, DEMO, true)));
  const r = await invoke({ contractId: FACTORY, method: 'create', args: [
    sv.addr(user.publicKey()), sv.bytes(owner.publicKey), sv.heirs(heirs), sv.u64(DEMO), sv.bool(true), sv.bytes(initSig), sv.assets(assets),
  ], ...as(user) });
  return { vault, r };
}

// ---- Vault A: single heir, takeover ------------------------------------------
const soleHeir = [{ pk: heirA.publicKey, payout: heirPayer.publicKey(), bps: 10_000 }];
const A = await create(userA, ownerA, soleHeir, [[XLM_SAC, 2000n * XLM], [USDC_SAC, usdcA / 2n]]);
log('factory.create (one tap, 1 heir)', A.r, { mlDsaSigs: 1 });
const a = vaultOps(A.vault, as(userA));
log('factory.move_funds', await invoke({ contractId: FACTORY, method: 'move_funds', args: [sv.addr(userA.publicKey()), sv.assets([[XLM_SAC, 100n * XLM], [USDC_SAC, usdcA / 2n]])], ...as(userA) }));
log('vault.deposit', await a.call('deposit', [sv.addr(userA.publicKey()), sv.assets([[XLM_SAC, 10n * XLM]])]));
log('vault.check_in', await a.call('check_in', [await a.sig(ownerA, 'check_in', [])]), { mlDsaSigs: 1 });
log('vault.spend (XLM)', await a.call('spend', [sv.addr(XLM_SAC), sv.addr(userA.publicKey()), sv.i128(5n * XLM), await a.sig(ownerA, 'spend', actionArgs.spend(XLM_SAC, userA.publicKey(), 5n * XLM))]), { mlDsaSigs: 1 });
log('vault.spend (USDC)', await a.call('spend', [sv.addr(USDC_SAC), sv.addr(userA.publicKey()), sv.i128(XLM), await a.sig(ownerA, 'spend', actionArgs.spend(USDC_SAC, userA.publicKey(), XLM))]), { mlDsaSigs: 1 });
log('vault.set_period', await a.call('set_period', [sv.u64(180), await a.sig(ownerA, 'set_per', actionArgs.set_per(180))]), { mlDsaSigs: 1 });
log('vault.set_period', await a.call('set_period', [sv.u64(DEMO), await a.sig(ownerA, 'set_per', actionArgs.set_per(DEMO))]), { mlDsaSigs: 1 });
log('vault.set_heirs (remove all)', await a.call('set_heirs', [sv.heirs([]), await a.sig(ownerA, 'set_heirs', actionArgs.set_heirs([]))]), { mlDsaSigs: 1 });
log('vault.set_heirs (1 heir, 100%)', await a.call('set_heirs', [sv.heirs(soleHeir), await a.sig(ownerA, 'set_heirs', actionArgs.set_heirs(soleHeir))]), { mlDsaSigs: 1 });
log('vault.open_claim (heir 0)', await a.call('open_claim', [sv.u32(0), await a.sig(heirA, 'claim', actionArgs.claim(0))], hs), { mlDsaSigs: 1 });
log('vault.cancel_claim', await a.call('cancel_claim', [await a.sig(ownerA, 'cancel', [])]), { mlDsaSigs: 1 });
log('vault.open_claim (heir 0)', await a.call('open_claim', [sv.u32(0), await a.sig(heirA, 'claim', actionArgs.claim(0))], hs), { mlDsaSigs: 1 });

// ---- Vault B: three heirs, KEM keys, sealed letter ---------------------------
const B = await create(userB, ownerB, soleHeir.map((h) => ({ ...h, pk: heirsB[0].publicKey, payout: payouts[0].publicKey() })), [[XLM_SAC, 1000n * XLM], [USDC_SAC, usdcB]]);
log('factory.create (B, 1 heir)', B.r, { mlDsaSigs: 1 });
const b = vaultOps(B.vault, as(userB));
const threeHeirs = heirsB.map((k, i) => ({ pk: k.publicKey, payout: payouts[i].publicKey(), bps: [3_333, 3_333, 3_334][i], kemPk: kemsB[i].publicKey }));
log('vault.set_heirs (3 heirs + KEM keys)', await b.call('set_heirs', [sv.heirs(threeHeirs), await b.sig(ownerB, 'set_heirs', actionArgs.set_heirs(threeHeirs))]), { mlDsaSigs: 1 });
const letterText = 'TEST letter for heir 1 (testnet demo). '.repeat(24).slice(0, 2048 - 1088 - 12 - 16);
const blob = await seal(kemsB[1].publicKey, letterText);
log(`vault.set_letter (${blob.length} B)`, await b.call('set_letter', [sv.u32(1), sv.bytes(blob), await b.sig(ownerB, 'set_letter', actionArgs.set_letter(1, blob))]), { mlDsaSigs: 1, letterBytes: blob.length });
const stored = new Uint8Array(await simulateView(B.vault, 'letter', [sv.u32(1)]));
if ((await unseal(kemsB[1].secretKey, stored)) !== letterText) throw new Error('letter round trip failed');
console.log('letter read back and decrypted with heir 1 ML-KEM key');
const scratch = await seal(kemsB[2].publicKey, 'TEST scratch letter');
log('vault.set_letter (heir 2, small)', await b.call('set_letter', [sv.u32(2), sv.bytes(scratch), await b.sig(ownerB, 'set_letter', actionArgs.set_letter(2, scratch))]), { mlDsaSigs: 1, letterBytes: scratch.length });
log('vault.clear_letter (heir 2)', await b.call('clear_letter', [sv.u32(2), await b.sig(ownerB, 'clear_letter', actionArgs.clear_letter(2))]), { mlDsaSigs: 1 });
log('vault.open_claim (heir 1 of 3)', await b.call('open_claim', [sv.u32(1), await b.sig(heirsB[1], 'claim', actionArgs.claim(1))], hs), { mlDsaSigs: 1 });

// ---- finish both claims ------------------------------------------------------
await a.waitClaimable();
log('vault.finish_claim (1 heir takeover)', await a.call('finish_claim', [sv.u32(0), sv.addrs([XLM_SAC, USDC_SAC]), await a.sig(heirA, 'finish', actionArgs.finish(0))], hs), { mlDsaSigs: 1 });
log('vault.spend (heir as owner)', await a.call('spend', [sv.addr(XLM_SAC), sv.addr(heirPayer.publicKey()), sv.i128(50n * XLM), await a.sig(heirA, 'spend', actionArgs.spend(XLM_SAC, heirPayer.publicKey(), 50n * XLM))], hs), { mlDsaSigs: 1 });
{
  const { nonce } = await vaultState(A.vault);
  const d = digest(A.vault, nonce, 'rotate', actionArgs.rotate(owner2.publicKey));
  log('vault.rotate_owner', await a.call('rotate_owner', [sv.bytes(owner2.publicKey), sv.bytes(signDigest(heirA.secretKey, d)), sv.bytes(signDigest(owner2.secretKey, d))], hs), { mlDsaSigs: 2 });
}
log('vault.check_in (rotated key)', await a.call('check_in', [await a.sig(owner2, 'check_in', [])], hs), { mlDsaSigs: 1 });

await b.waitClaimable();
const before = { xlm: await balance(XLM_SAC, B.vault), usdc: await balance(USDC_SAC, B.vault) };
log('vault.finish_claim (3-heir split)', await b.call('finish_claim', [sv.u32(2), sv.addrs([XLM_SAC, USDC_SAC]), await b.sig(heirsB[2], 'finish', actionArgs.finish(2))], hs), { mlDsaSigs: 1 });
const split = [];
for (const p of payouts) split.push({ payout: p.publicKey(), xlm: (await balance(XLM_SAC, p.publicKey())).toString(), usdc: (await balance(USDC_SAC, p.publicKey())).toString() });
console.log('vault B before split', before, 'payout balances after', split);
const closedState = await vaultState(B.vault);
if (!closedState.closed) throw new Error('vault B not closed');
let closedRejects = false;
try { await b.call('check_in', [await b.sig(ownerB, 'check_in', [])]); } catch { closedRejects = true; }
if (!closedRejects) throw new Error('closed vault accepted check_in');
console.log('closed vault B rejected owner check_in');
log('SAC transfer into closed vault', await invoke({ contractId: XLM_SAC, method: 'transfer', args: [sv.addr(userB.publicKey()), sv.addr(B.vault), sv.i128(3n * XLM)], ...as(userB) }));
log('vault.distribute (late XLM)', await b.call('distribute', [sv.addr(XLM_SAC)]));

// ---- Ed25519 comparison rows -----------------------------------------------
log('classic payment (Ed25519)', await classic(userA, [Operation.payment({ destination: heirPayer.publicKey(), asset: Asset.native(), amount: '1' })]));
log('SAC transfer (Ed25519 auth)', await invoke({ contractId: XLM_SAC, method: 'transfer', args: [sv.addr(userA.publicKey()), sv.addr(heirPayer.publicKey()), sv.i128(XLM)], ...as(userA) }));
if (PROBE) {
  const msg = digest(A.vault, 999, 'bench', []);
  const ml = ml_dsa65.sign(msg, owner2.secretKey, { context: CONTEXT });
  log('probe ML-DSA-65 verify', await invoke({ contractId: PROBE, method: 'verify', args: [sv.bytes(owner2.publicKey), sv.bytes(msg), sv.bytes(ml), sv.bytes(CONTEXT)], ...as(userA) }), { sigBytes: ml.length, pkBytes: owner2.publicKey.length });
  const ed = userA.sign(Buffer.from(msg));
  log('probe Ed25519 verify', await invoke({ contractId: PROBE, method: 'verify_ed25519', args: [sv.bytes(userA.rawPublicKey()), sv.bytes(msg), sv.bytes(ed)], ...as(userA) }), { sigBytes: ed.length, pkBytes: 32 });
}

const out = {
  network: 'testnet', factory: FACTORY, probe: PROBE,
  vaultA: A.vault, vaultB: B.vault, userA: userA.publicKey(), userB: userB.publicKey(), heirFeePayer: heirPayer.publicKey(),
  ownerKeyHash: hex(keyHash(ownerA.publicKey)), vaultBBeforeSplit: before, split, finalA: await vaultState(A.vault), finalB: await vaultState(B.vault), rows,
};
writeFileSync('out/e2e-run.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
console.log('done; vaults', A.vault, B.vault);
