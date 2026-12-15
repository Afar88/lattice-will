// End-to-end run on Stellar TESTNET with freshly generated TEST WALLETS.
// Exercises every vault/factory function and records real fees and sizes.
// Usage: node e2e.mjs [factoryId] [probeId]
import { writeFileSync, mkdirSync } from 'node:fs';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Asset, Horizon, Keypair, Operation, TransactionBuilder, Networks } from '@stellar/stellar-sdk';
import {
  HORIZON_URL, NETWORK, USDC_ISSUER, USDC_SAC, XLM_SAC, actionArgs, digest, invoke, keyHash, newMlKey,
  signDigest, simulateView, sv, vaultState,
} from './lib/lattice.mjs';

const FACTORY = process.argv[2] ?? 'CDC2NOCJRTTLJVYWPTSP6K22NKKIEFGCAU56ZGW35Q75OV7F4UXH2BUN';
const PROBE = process.argv[3];
const DEMO = 120;
const horizon = new Horizon.Server(HORIZON_URL);
const USDC = new Asset('USDC', USDC_ISSUER);
const hex = (u) => Buffer.from(u).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const log = (step, r, extra = {}) => {
  rows.push({ step, hash: r.hash, feeCharged: r.feeCharged, envelopeBytes: r.envelopeBytes, ...extra });
  console.log(`${step.padEnd(28)} ${r.hash} fee=${r.feeCharged} env=${r.envelopeBytes}B`);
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

// ---- TEST WALLETS (testnet only, never reuse) -------------------------------
const user = Keypair.random();
const heirPayer = Keypair.random();
const owner = newMlKey();
const heir = newMlKey();
const owner2 = newMlKey();
await Promise.all([friendbot(user.publicKey()), friendbot(heirPayer.publicKey())]);
mkdirSync('out', { recursive: true });
writeFileSync('out/test-wallets.secret.json', JSON.stringify({
  label: 'TEST WALLETS - Stellar testnet only. Not for real funds.',
  user: { publicKey: user.publicKey(), secret: user.secret() },
  heirFeePayer: { publicKey: heirPayer.publicKey(), secret: heirPayer.secret() },
  ownerMlDsaSeed: hex(owner.seed), heirMlDsaSeed: hex(heir.seed), rotatedOwnerMlDsaSeed: hex(owner2.seed),
}, null, 2));
console.log('TEST user G:', user.publicKey(), ' TEST heir fee payer G:', heirPayer.publicKey());

// Real testnet USDC via the SDEX: trustline + XLM->USDC path payment.
log('classic: trustline+buy USDC', await classic(user, [
  Operation.changeTrust({ asset: USDC }),
  Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '100', destination: user.publicKey(), destAsset: USDC, destMin: '0.0000001', path: [] }),
]));
const usdcBal = (await horizon.loadAccount(user.publicKey())).balances.find((b) => b.asset_code === 'USDC').balance;
const usdcUnits = BigInt(Math.round(Number(usdcBal) * 1e7));
console.log('USDC bought:', usdcBal);

const vault = await simulateView(FACTORY, 'vault_address', [sv.addr(user.publicKey())]);
console.log('predicted vault:', vault);

const us = { source: user.publicKey(), signer: user };
const hs = { source: heirPayer.publicKey(), signer: heirPayer };
const callVault = (method, args, who = us) => invoke({ contractId: vault, method, args, ...who });
async function ownerSig(key, action, args) {
  const { nonce } = await vaultState(vault);
  const d = digest(vault, nonce, action, args);
  const view = await simulateView(vault, 'digest', [sv.sym(action), sv.vec(args)]);
  if (hex(view) !== hex(d)) throw new Error(`digest mismatch for ${action}`);
  return signDigest(key.secretKey, d);
}

// 1. One tap: create vault + move XLM and USDC in one tx.
const initSig = signDigest(owner.secretKey, digest(vault, 0, 'init', actionArgs.init(owner.publicKey, heir.publicKey, DEMO, true)));
const xlmMove = 2000n * 10_000_000n;
log('factory.create (one tap)', await invoke({ contractId: FACTORY, method: 'create', args: [
  sv.addr(user.publicKey()), sv.bytes(owner.publicKey), sv.optBytes(heir.publicKey), sv.u64(DEMO), sv.bool(true), sv.bytes(initSig),
  sv.assets([[XLM_SAC, xlmMove], [USDC_SAC, usdcUnits / 2n]]),
], ...us }), { mlDsaSigs: 1 });
console.log('vault state:', await vaultState(vault));

log('factory.move_funds', await invoke({ contractId: FACTORY, method: 'move_funds', args: [sv.addr(user.publicKey()), sv.assets([[XLM_SAC, 100n * 10_000_000n], [USDC_SAC, usdcUnits / 2n]])], ...us }));
log('vault.deposit', await callVault('deposit', [sv.addr(user.publicKey()), sv.assets([[XLM_SAC, 10n * 10_000_000n]])]));
log('vault.check_in', await callVault('check_in', [sv.bytes(await ownerSig(owner, 'check_in', []))]), { mlDsaSigs: 1 });
const spendArgs = actionArgs.spend(XLM_SAC, user.publicKey(), 5n * 10_000_000n);
log('vault.spend (XLM)', await callVault('spend', [sv.addr(XLM_SAC), sv.addr(user.publicKey()), sv.i128(5n * 10_000_000n), sv.bytes(await ownerSig(owner, 'spend', spendArgs))]), { mlDsaSigs: 1 });
const usdcSpend = actionArgs.spend(USDC_SAC, user.publicKey(), 10_000_000n);
log('vault.spend (USDC)', await callVault('spend', [sv.addr(USDC_SAC), sv.addr(user.publicKey()), sv.i128(10_000_000n), sv.bytes(await ownerSig(owner, 'spend', usdcSpend))]), { mlDsaSigs: 1 });
log('vault.set_period', await callVault('set_period', [sv.u64(180), sv.bytes(await ownerSig(owner, 'set_per', actionArgs.set_per(180)))]), { mlDsaSigs: 1 });
log('vault.set_period', await callVault('set_period', [sv.u64(DEMO), sv.bytes(await ownerSig(owner, 'set_per', actionArgs.set_per(DEMO)))]), { mlDsaSigs: 1 });
log('vault.set_heir (remove)', await callVault('set_heir', [sv.optBytes(null), sv.bytes(await ownerSig(owner, 'set_heir', actionArgs.set_heir(null)))]), { mlDsaSigs: 1 });
log('vault.set_heir', await callVault('set_heir', [sv.optBytes(heir.publicKey), sv.bytes(await ownerSig(owner, 'set_heir', actionArgs.set_heir(heir.publicKey)))]), { mlDsaSigs: 1 });

// Heir flow, paid for by a different Ed25519 fee payer.
log('vault.open_claim (heir)', await callVault('open_claim', [sv.bytes(await ownerSig(heir, 'claim', []))], hs), { mlDsaSigs: 1 });
log('vault.cancel_claim', await callVault('cancel_claim', [sv.bytes(await ownerSig(owner, 'cancel', []))]), { mlDsaSigs: 1 });
log('vault.open_claim (heir)', await callVault('open_claim', [sv.bytes(await ownerSig(heir, 'claim', []))], hs), { mlDsaSigs: 1 });
let st = await vaultState(vault);
console.log('waiting for timer, deadline', st.deadline);
for (;;) {
  st = await vaultState(vault);
  if (st.claimable) break;
  await sleep(10_000);
}
log('vault.finish_claim (heir)', await callVault('finish_claim', [sv.bytes(await ownerSig(heir, 'finish', []))], hs), { mlDsaSigs: 1 });
const heirSpend = actionArgs.spend(XLM_SAC, heirPayer.publicKey(), 50n * 10_000_000n);
log('vault.spend (heir as owner)', await callVault('spend', [sv.addr(XLM_SAC), sv.addr(heirPayer.publicKey()), sv.i128(50n * 10_000_000n), sv.bytes(await ownerSig(heir, 'spend', heirSpend))], hs), { mlDsaSigs: 1 });
{
  const { nonce } = await vaultState(vault);
  const d = digest(vault, nonce, 'rotate', actionArgs.rotate(owner2.publicKey));
  log('vault.rotate_owner', await callVault('rotate_owner', [sv.bytes(owner2.publicKey), sv.bytes(signDigest(heir.secretKey, d)), sv.bytes(signDigest(owner2.secretKey, d))], hs), { mlDsaSigs: 2 });
}
log('vault.check_in (rotated key)', await callVault('check_in', [sv.bytes(await ownerSig(owner2, 'check_in', []))], hs), { mlDsaSigs: 1 });

// ---- Ed25519 comparison rows -----------------------------------------------
log('classic payment (Ed25519)', await classic(user, [Operation.payment({ destination: heirPayer.publicKey(), asset: Asset.native(), amount: '1' })]));
log('SAC transfer (Ed25519 auth)', await invoke({ contractId: XLM_SAC, method: 'transfer', args: [sv.addr(user.publicKey()), sv.addr(heirPayer.publicKey()), sv.i128(10_000_000n)], ...us }));
if (PROBE) {
  const msg = digest(vault, 999, 'bench', []);
  const ml = ml_dsa65.sign(msg, owner2.secretKey, { context: new TextEncoder().encode('lattice-will/v1') });
  log('probe ML-DSA-65 verify', await invoke({ contractId: PROBE, method: 'verify', args: [sv.bytes(owner2.publicKey), sv.bytes(msg), sv.bytes(ml), sv.bytes(new TextEncoder().encode('lattice-will/v1'))], ...us }), { sigBytes: ml.length, pkBytes: owner2.publicKey.length });
  const ed = user.sign(Buffer.from(msg));
  log('probe Ed25519 verify', await invoke({ contractId: PROBE, method: 'verify_ed25519', args: [sv.bytes(user.rawPublicKey()), sv.bytes(msg), sv.bytes(ed)], ...us }), { sigBytes: ed.length, pkBytes: 32 });
}

const final = await vaultState(vault);
const out = { network: 'testnet', factory: FACTORY, probe: PROBE, vault, user: user.publicKey(), heirFeePayer: heirPayer.publicKey(), ownerKeyHash: hex(keyHash(owner.publicKey)), finalState: final, rows };
writeFileSync('out/e2e-run.json', JSON.stringify(out, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
console.log('done; vault', vault);
