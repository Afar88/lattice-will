// resume the interrupted run: keys persisted, vault already created+funded+checked-in.
// does: open_claim -> waitClaimable -> finish_claim -> heir check_in -> heir spend
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { Asset, Keypair, Networks } from '@stellar/stellar-sdk';
import { actionArgs, digest, invoke, newMlKey, signDigest, simulateView, sv, vaultState } from './lib/lattice-mainnet.mjs';

const vault = readFileSync('out/mainnet-vault.txt', 'utf8').trim();
const keys = JSON.parse(readFileSync('out/mainnet-keys.secret.json', 'utf8'));
const hex = (u) => Buffer.from(u).toString('hex');
const unhex = (h) => new Uint8Array(Buffer.from(h, 'hex'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const XLM_SAC = Asset.native().contractId(Networks.PUBLIC);
const XLM = 10_000_000n;
const rows = [];
const log = (step, r, extra = {}) => {
  rows.push({ step, hash: r.hash, feeCharged: r.feeCharged, envelopeBytes: r.envelopeBytes, ...extra });
  console.log(`${step.padEnd(36)} ${r.hash} fee=${r.feeCharged} env=${r.envelopeBytes}B`);
};
const deployer = Keypair.fromSecret(process.env.DEPLOYER_SECRET);
const ownerA = { publicKey: unhex(keys.ownerA_pk), secretKey: unhex(keys.ownerA_sk) };
const heirA = { publicKey: unhex(keys.heirA_pk), secretKey: unhex(keys.heirA_sk) };
const as = { source: deployer.publicKey(), signer: deployer };

async function sig(key, action, args) {
  // gentle pacing: the public mainnet rpc rate-limits bursts
  await sleep(3_000);
  const { nonce } = await vaultState(vault);
  const d = digest(vault, nonce, action, args);
  const view = await simulateView(vault, 'digest', [sv.sym(action), sv.vec(args)]);
  if (hex(view) !== hex(d)) throw new Error(`digest mismatch for ${action}`);
  return sv.bytes(signDigest(key.secretKey, d));
}
async function call(method, argsFn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await invoke({ contractId: vault, method, args: await argsFn(), ...as });
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (attempt >= 4 || !/Crypto|InvalidInput|verify|signature|queue full|retry later|rate/i.test(msg)) throw e;
      const wait = 10_000 * (attempt + 1);
      console.log(`${method}: transient error (${msg.slice(0, 60)}), retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

const st = await vaultState(vault);
console.log('vault state now: claimable =', st.claimable, 'nonce =', st.nonce?.toString(), 'heirs =', st.heir_count);
log('vault.open_claim (heir ML-DSA-65)', await call('open_claim', async () => [sv.u32(0), await sig(heirA, 'claim', actionArgs.claim(0))]), { mlDsaSigs: 1 });
for (;;) {
  if ((await vaultState(vault)).claimable) break;
  await sleep(8_000);
}
log('vault.finish_claim (1-heir takeover)', await call('finish_claim', async () => [sv.u32(0), sv.addrs([XLM_SAC]), await sig(heirA, 'finish', actionArgs.finish(0))]), { mlDsaSigs: 1 });
log('vault.check_in (heir as new owner)', await call('check_in', async () => [await sig(heirA, 'check_in', [])]), { mlDsaSigs: 1 });
log('vault.spend 0.3 XLM (heir as owner)', await call('spend', async () => [sv.addr(XLM_SAC), sv.addr(deployer.publicKey()), sv.i128(3n * XLM / 10n), await sig(heirA, 'spend', actionArgs.spend(XLM_SAC, deployer.publicKey(), 3n * XLM / 10n))]), { mlDsaSigs: 1 });
console.log('inheritance takeover verified on mainnet');
writeFileSync('out/mainnet-claim-rows.json', JSON.stringify(rows, null, 2));
console.log('RESUME COMPLETE');
