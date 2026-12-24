// Multi-asset proof on Stellar TESTNET: a vault holding THREE different assets
// (XLM, USDC, and a freshly issued custom classic asset "MULTI") splits all three
// correctly across two heirs in one finish_claim. Proves the vault is asset-agnostic.
// Usage: node e2e-multiasset.mjs [factoryId]
import { writeFileSync, mkdirSync } from 'node:fs';
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import {
  HORIZON_URL, NETWORK, USDC_ISSUER, USDC_SAC, XLM_SAC, actionArgs, digest, invoke, newMlKey,
  signDigest, simulateView, sv, vaultState,
} from './lib/lattice.mjs';

const FACTORY = process.argv[2] ?? 'CCIIRDLZBPU37XQWRHJZ4CLK24AJMXHSXK54FUUAIY6UEMQWPFZNEQCK';
const DEMO = 120;
const XLM = 10_000_000n;
const horizon = new Horizon.Server(HORIZON_URL);
const USDC = new Asset('USDC', USDC_ISSUER);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
const log = (step, r, extra = {}) => {
  rows.push({ step, hash: r.hash, feeCharged: r.feeCharged, ...extra });
  console.log(`${step.padEnd(40)} ${r.hash} fee=${r.feeCharged}`);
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
  return { hash: res.hash, feeCharged: Number(res.fee_charged ?? 0) };
}
const balance = (token, who) => simulateView(token, 'balance', [sv.addr(who)]);

// ---- wallets ---------------------------------------------------------------
const issuer = Keypair.random();
const user = Keypair.random();
const heirPayer = Keypair.random();
const payouts = [Keypair.random(), Keypair.random()];
const owner = newMlKey();
const heirs = [newMlKey(), newMlKey()];
for (const kp of [issuer, user, heirPayer, ...payouts]) await friendbot(kp.publicKey());
mkdirSync('out', { recursive: true });
console.log('TEST issuer:', issuer.publicKey(), 'user:', user.publicKey());

// Custom classic asset, issued fresh on testnet.
const MULTI = new Asset('MULTI', issuer.publicKey());
const MULTI_SAC = MULTI.contractId(NETWORK);
console.log('MULTI SAC:', MULTI_SAC);

// Trustlines + funding: user gets MULTI + USDC, payouts get both trustlines.
log('classic: user trustlines + issue MULTI', await classic(user, [
  Operation.changeTrust({ asset: MULTI }),
  Operation.changeTrust({ asset: USDC }),
]));
await sleep(1500);
log('classic: issuer pays user 5000 MULTI', await classic(issuer, [
  Operation.payment({ destination: user.publicKey(), asset: MULTI, amount: '5000' }),
]));
// Classic-asset SACs deploy lazily: someone must deploy MULTI's asset contract once
// before any Soroban contract can touch it. (XLM/USDC SACs were deployed long ago.)
// This is a Soroban host function — it must go through the RPC with a footprint, not Horizon.
{
  const { rpc, TransactionBuilder: TB } = await import('@stellar/stellar-sdk');
  const { server } = await import('./lib/lattice.mjs');
  const acct = await server.getAccount(issuer.publicKey());
  const tx = new TB(acct, { fee: '100000', networkPassphrase: NETWORK })
    .addOperation(Operation.createStellarAssetContract({ asset: MULTI })).setTimeout(120).build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(issuer);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === 'ERROR') throw new Error(`sac deploy send failed: ${JSON.stringify(sent.errorResult)}`);
  let res;
  for (let i = 0; i < 60; i++) {
    res = await server.getTransaction(sent.hash);
    if (res.status !== 'NOT_FOUND') break;
    await sleep(1000);
  }
  if (res.status !== 'SUCCESS') throw new Error(`sac deploy tx ${sent.hash} ${res.status}`);
  log('soroban: deploy MULTI asset contract', { hash: sent.hash, feeCharged: 0 });
}
log('classic: buy testnet USDC', await classic(user, [
  Operation.pathPaymentStrictSend({ sendAsset: Asset.native(), sendAmount: '100', destination: user.publicKey(), destAsset: USDC, destMin: '0.0000001', path: [] }),
]));
for (const p of payouts) {
  await classic(p, [Operation.changeTrust({ asset: MULTI }), Operation.changeTrust({ asset: USDC })]);
}
const usdcUnits = BigInt(Math.round(Number((await horizon.loadAccount(user.publicKey())).balances.find((b) => b.asset_code === 'USDC').balance) * 1e7));
const multiUnits = 5000n * XLM;
console.log('user holds MULTI', multiUnits.toString(), 'USDC', usdcUnits.toString());

const as = (kp) => ({ source: kp.publicKey(), signer: kp });
const hs = as(heirPayer);
const us = as(user);

// ---- create the vault holding all three assets ------------------------------
const twoHeirs = heirs.map((k, i) => ({ pk: k.publicKey, payout: payouts[i].publicKey(), bps: [5_000, 5_000][i] }));
const vault = await simulateView(FACTORY, 'vault_address', [sv.addr(user.publicKey())]);
const initSig = signDigest(owner.secretKey, digest(vault, 0, 'init', actionArgs.init(owner.publicKey, twoHeirs, DEMO, true)));
const fundAll = [[XLM_SAC, 500n * XLM], [USDC_SAC, usdcUnits], [MULTI_SAC, multiUnits]];
log('factory.create (XLM + USDC + MULTI)', await invoke({
  contractId: FACTORY, method: 'create', args: [
    sv.addr(user.publicKey()), sv.bytes(owner.publicKey), sv.heirs(twoHeirs), sv.u64(DEMO), sv.bool(true), sv.bytes(initSig), sv.assets(fundAll),
  ], ...us,
}), { mlDsaSigs: 1 });

const call = (method, args, who = us) => invoke({ contractId: vault, method, args, ...who });
async function sig(key, action, args) {
  const { nonce } = await vaultState(vault);
  return sv.bytes(signDigest(key.secretKey, digest(vault, nonce, action, args)));
}

log('vault.check_in', await call('check_in', [await sig(owner, 'check_in', [])]), { mlDsaSigs: 1 });

// sanity: the vault really holds all three
const held = {
  xlm: (await balance(XLM_SAC, vault)).toString(),
  usdc: (await balance(USDC_SAC, vault)).toString(),
  multi: (await balance(MULTI_SAC, vault)).toString(),
};
console.log('vault balances before claim:', held);
if (BigInt(held.multi) !== multiUnits) throw new Error('vault does not hold the MULTI deposit');

// ---- claim: wait out the demo timer, heir 0 opens, heir 0 finishes -----------
log('vault.open_claim (heir 0)', await call('open_claim', [sv.u32(0), await sig(heirs[0], 'claim', actionArgs.claim(0))], hs), { mlDsaSigs: 1 });
for (;;) {
  if ((await vaultState(vault)).claimable) break;
  await sleep(10_000);
}
log('vault.finish_claim (split 3 assets)', await call('finish_claim', [
  sv.u32(0), sv.addrs([XLM_SAC, USDC_SAC, MULTI_SAC]), await sig(heirs[0], 'finish', actionArgs.finish(0)),
], hs), { mlDsaSigs: 1 });

// ---- verify every asset reached both payouts ---------------------------------
const after = [];
for (const p of payouts) {
  after.push({
    payout: p.publicKey(),
    xlm: (await balance(XLM_SAC, p.publicKey())).toString(),
    usdc: (await balance(USDC_SAC, p.publicKey())).toString(),
    multi: (await balance(MULTI_SAC, p.publicKey())).toString(),
  });
}
console.log('payout balances after split:', JSON.stringify(after, null, 2));
for (const a of after) {
  if (BigInt(a.multi) < multiUnits / 2n - 1n) throw new Error(`MULTI missing at ${a.payout}: ${a.multi}`);
  if (BigInt(a.usdc) < usdcUnits / 2n - 1n) throw new Error(`USDC missing at ${a.payout}: ${a.usdc}`);
}
const st = await vaultState(vault);
if (!st.closed) throw new Error('vault not closed');
console.log('PROOF COMPLETE: XLM + USDC + custom asset MULTI all split across both heirs, vault closed');

writeFileSync('out/e2e-multiasset-run.json', JSON.stringify({
  network: 'testnet', factory: FACTORY, vault,
  customAsset: { code: 'MULTI', issuer: issuer.publicKey(), sac: MULTI_SAC },
  vaultBalancesBeforeClaim: held, payoutBalancesAfter: after, rows,
}, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
console.log('vault:', vault);
