// MAINNET end-to-end demo: full inheritance cycle with real costs documented.
// create vault -> check_in -> spend -> silence (120s demo) -> heir claim -> payout -> closed.
// Usage: DEPLOYER_SECRET=... node e2e-mainnet.mjs <factoryId>
import { writeFileSync } from 'node:fs';
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  CONTEXT, HORIZON_URL, NETWORK, actionArgs, digest, invoke, keyHash, newMlKey,
  signDigest, simulateView, sv, vaultState,
} from './lib/lattice-mainnet.mjs';

const FACTORY = process.argv[2];
if (!FACTORY) throw new Error('need factory id');
const DEMO = 120;
const XLM = 10_000_000n;
const horizon = new Horizon.Server(HORIZON_URL);
const hex = (u) => Buffer.from(u).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const log = (step, r, extra = {}) => {
  rows.push({ step, hash: r.hash, feeCharged: r.feeCharged, envelopeBytes: r.envelopeBytes, ...extra });
  console.log(`${step.padEnd(36)} ${r.hash} fee=${r.feeCharged} env=${r.envelopeBytes}B`);
};

// mainnet XLM SAC — derived, not hardcoded
import { Networks } from '@stellar/stellar-sdk';
const XLM_SAC = Asset.native().contractId(Networks.PUBLIC);
console.log('mainnet XLM SAC:', XLM_SAC);

async function classic(kp, ops) {
  const acct = await horizon.loadAccount(kp.publicKey());
  const b = new TransactionBuilder(acct, { fee: '1000', networkPassphrase: NETWORK });
  ops.forEach((o) => b.addOperation(o));
  const tx = b.setTimeout(60).build();
  tx.sign(kp);
  const res = await horizon.submitTransaction(tx);
  return { hash: res.hash, feeCharged: Number(res.fee_charged ?? 0), envelopeBytes: Buffer.from(tx.toXDR(), 'base64').length };
}
const as = (kp) => ({ source: kp.publicKey(), signer: kp });

// demo identities — deployer plays every classical role (no seeding cost);
// the PQ keys are what actually matters and they are fresh random keys.
const deployerKp = Keypair.fromSecret(process.env.DEPLOYER_SECRET);
const userA = deployerKp;
const heirPayer = deployerKp;
const ownerA = newMlKey();
const heirA = newMlKey();
writeFileSync('out/mainnet-keys.secret.json', JSON.stringify({
  userA: userA.secret(), heirPayer: heirPayer.secret(),
  ownerA_pk: hex(ownerA.publicKey), ownerA_sk: hex(ownerA.secretKey),
  heirA_pk: hex(heirA.publicKey), heirA_sk: hex(heirA.secretKey),
}, null, 2));


function vaultOps(vault, payer) {
  async function stableNonce() {
    let n = (await vaultState(vault)).nonce?.toString();
    for (let i = 0; i < 6; i++) {
      await sleep(4_000);
      const m = (await vaultState(vault)).nonce?.toString();
      if (m === n) return n;
      n = m;
    }
    return n;
  }
  async function call(method, argsOrFn, who = payer) {
    for (let attempt = 0; ; attempt++) {
      const args = typeof argsOrFn === 'function' ? await argsOrFn() : argsOrFn;
      try {
        return await invoke({ contractId: vault, method, args, ...who });
      } catch (e) {
        if (attempt >= 2 || !/Crypto|InvalidInput|verify|signature/i.test(String(e && e.message || e))) throw e;
        console.log(`${method}: crypto error on attempt ${attempt + 1}, waiting for rpc nodes to settle and retrying`);
        await sleep(6_000);
      }
    }
  }
  async function sig(key, action, args) {
    const nonce = await stableNonce();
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

const soleHeir = [{ pk: heirA.publicKey, payout: heirPayer.publicKey(), bps: 10_000 }];
const vault = await simulateView(FACTORY, 'vault_address', [sv.addr(userA.publicKey())]);
console.log('vault address (precomputed):', vault);
const initSig = signDigest(ownerA.secretKey, digest(vault, 0, 'init', actionArgs.init(ownerA.publicKey, soleHeir, DEMO, true)));
const r = await invoke({ contractId: FACTORY, method: 'create', args: [
  sv.addr(userA.publicKey()), sv.bytes(ownerA.publicKey), sv.heirs(soleHeir), sv.u64(DEMO), sv.bool(true), sv.bytes(initSig), sv.assets([[XLM_SAC, 1n * XLM]]),
], ...as(userA) });
log('factory.create (mainnet, 1 heir)', r, { mlDsaSigs: 1 });
writeFileSync('out/mainnet-vault.txt', vault + '\n');

const a = vaultOps(vault, as(userA));
log('vault.check_in (ML-DSA-65)', await a.call('check_in', async () => [await a.sig(ownerA, 'check_in', [])]), { mlDsaSigs: 1 });
log('vault.spend 0.5 XLM (ML-DSA-65)', await a.call('spend', async () => [sv.addr(XLM_SAC), sv.addr(userA.publicKey()), sv.i128(XLM / 2n), await a.sig(ownerA, 'spend', actionArgs.spend(XLM_SAC, userA.publicKey(), XLM / 2n))]), { mlDsaSigs: 1 });

console.log('waiting for 120s demo silence timer to expire...');
await sleep(125_000);
const hs = as(heirPayer);
log('vault.open_claim (heir ML-DSA-65)', await a.call('open_claim', async () => [sv.u32(0), await a.sig(heirA, 'claim', actionArgs.claim(0))], hs), { mlDsaSigs: 1 });
await a.waitClaimable();
log('vault.finish_claim (1-heir takeover)', await a.call('finish_claim', async () => [sv.u32(0), sv.addrs([XLM_SAC]), await a.sig(heirA, 'finish', actionArgs.finish(0))], hs), { mlDsaSigs: 1 });
// after a 1-heir takeover the heir IS the owner — prove it with a check_in signed by the heir key
log('vault.check_in (heir as new owner)', await a.call('check_in', async () => [await a.sig(heirA, 'check_in', [])], hs), { mlDsaSigs: 1 });
log('vault.spend 0.3 XLM (heir as owner)', await a.call('spend', async () => [sv.addr(XLM_SAC), sv.addr(heirPayer.publicKey()), sv.i128(3n * XLM / 10n), await a.sig(heirA, 'spend', actionArgs.spend(XLM_SAC, heirPayer.publicKey(), 3n * XLM / 10n))], hs), { mlDsaSigs: 1 });
console.log('inheritance takeover verified on mainnet');

writeFileSync('out/mainnet-run.json', JSON.stringify({
  network: 'mainnet', factory: FACTORY, vault, timestamp: new Date().toISOString(), rows,
}, null, 2));
console.log('MAINNET RUN COMPLETE — out/mainnet-run.json');
