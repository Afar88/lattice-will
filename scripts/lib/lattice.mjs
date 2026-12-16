// Lattice Will client library (Node + browser): digests, ML-DSA-65 signing,
// and Soroban calls against the vault and factory contracts.
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  Address, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr,
} from '@stellar/stellar-sdk';

export const NETWORK = Networks.TESTNET;
export const RPC_URL = 'https://soroban-testnet.stellar.org';
export const HORIZON_URL = 'https://horizon-testnet.stellar.org';
export const CONTEXT = new TextEncoder().encode('lattice-will/v1');
export const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
export const XLM_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
export const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';
export const DAY = 86400;
export const DEMO_PERIOD = 120;
export const DEFAULT_PERIOD = 180 * DAY;

export const server = new rpc.Server(RPC_URL);

// ---- keys -------------------------------------------------------------
export function mlKeyFromSeed(seed) {
  const { publicKey, secretKey } = ml_dsa65.keygen(seed);
  return { seed, publicKey, secretKey };
}
export function newMlKey() {
  return mlKeyFromSeed(crypto.getRandomValues(new Uint8Array(32)));
}
export const keyHash = (pk) => sha256(pk);

// ---- ScVal helpers ----------------------------------------------------
export const sv = {
  bytes: (u8) => xdr.ScVal.scvBytes(Buffer.from(u8)),
  optBytes: (u8) => (u8 ? xdr.ScVal.scvBytes(Buffer.from(u8)) : xdr.ScVal.scvVoid()),
  u32: (n) => xdr.ScVal.scvU32(Number(n)),
  u64: (n) => nativeToScVal(BigInt(n), { type: 'u64' }),
  i128: (n) => nativeToScVal(BigInt(n), { type: 'i128' }),
  bool: (b) => xdr.ScVal.scvBool(b),
  sym: (s) => xdr.ScVal.scvSymbol(s),
  addr: (a) => new Address(a).toScVal(),
  vec: (items) => xdr.ScVal.scvVec(items),
  /** `Vec<Heir>` as the contract expects it: `{ pk, payout, bps, kemPk? }[]` -> ScMap per heir (keys sorted). */
  heirs: (list) => xdr.ScVal.scvVec(list.map((h) => xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: xdr.ScVal.scvU32(h.bps) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('kem_pk'), val: h.kemPk ? xdr.ScVal.scvBytes(Buffer.from(h.kemPk)) : xdr.ScVal.scvVoid() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('payout'), val: new Address(h.payout).toScVal() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('pk'), val: xdr.ScVal.scvBytes(Buffer.from(h.pk)) }),
  ]))),
  addrs: (list) => xdr.ScVal.scvVec(list.map((a) => new Address(a).toScVal())),
  assets: (list) => xdr.ScVal.scvVec(list.map(([token, amt]) => xdr.ScVal.scvVec([new Address(token).toScVal(), nativeToScVal(BigInt(amt), { type: 'i128' })]))),
};

/** sha256(xdr(("lw_v1", vault, nonce, action, args))) — mirrors the contract. */
export function digest(vault, nonce, action, args) {
  const pre = xdr.ScVal.scvVec([sv.sym('lw_v1'), sv.addr(vault), sv.u64(nonce), sv.sym(action), sv.vec(args)]);
  return sha256(pre.toXDR());
}

export function signDigest(secretKey, d) {
  return ml_dsa65.sign(d, secretKey, { context: CONTEXT });
}

/** What the owner signs for a heir list: `[(sha256(pk), payout, bps, sha256(kem_pk)?)]`. */
export const heirsCommitment = (heirs) => sv.vec(heirs.map((h) => sv.vec([
  sv.bytes(keyHash(h.pk)), sv.addr(h.payout), sv.u32(h.bps), sv.optBytes(h.kemPk && sha256(h.kemPk)),
])));

/** Args each action signs over, in the contract's order. */
export const actionArgs = {
  init: (ownerPk, heirs, period, demo) => [sv.bytes(keyHash(ownerPk)), heirsCommitment(heirs), sv.u64(period), sv.bool(demo)],
  check_in: () => [],
  spend: (token, to, amount) => [sv.addr(token), sv.addr(to), sv.i128(amount)],
  set_heirs: (heirs) => [heirsCommitment(heirs)],
  set_letter: (heirIndex, blob) => [sv.u32(heirIndex), sv.bytes(sha256(blob))],
  clear_letter: (heirIndex) => [sv.u32(heirIndex)],
  set_per: (period) => [sv.u64(period)],
  rotate: (newPk) => [sv.bytes(keyHash(newPk))],
  cancel: () => [],
  claim: (heirIndex) => [sv.u32(heirIndex)],
  finish: (heirIndex) => [sv.u32(heirIndex)],
};

// ---- RPC --------------------------------------------------------------
export async function simulateView(contractId, method, args = [], source) {
  const acct = source ? await server.getAccount(source) : { accountId: () => Keypair.random().publicKey(), sequenceNumber: () => '0', incrementSequenceNumber() {} };
  const tx = new TransactionBuilder(acct, { fee: '100', networkPassphrase: NETWORK })
    .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}

/**
 * Builds, simulates, signs (Ed25519 fee payer) and submits one contract call.
 * `signer` is a Keypair, or an async (txXdr) => signedXdr for wallets.
 */
export async function invoke({ contractId, method, args, source, signer }) {
  const acct = await server.getAccount(source);
  const tx = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: NETWORK })
    .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(120).build();
  const prepared = await server.prepareTransaction(tx);
  let signedXdr;
  if (typeof signer === 'function') signedXdr = await signer(prepared.toXDR());
  else { prepared.sign(signer); signedXdr = prepared.toXDR(); }
  const signed = TransactionBuilder.fromXDR(signedXdr, NETWORK);
  const sent = await server.sendTransaction(signed);
  if (sent.status === 'ERROR') throw new Error(`send failed: ${JSON.stringify(sent.errorResult)}`);
  let res;
  for (let i = 0; i < 60; i++) {
    res = await server.getTransaction(sent.hash);
    if (res.status !== 'NOT_FOUND') break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (res.status !== 'SUCCESS') throw new Error(`tx ${sent.hash} ${res.status}`);
  const envelopeBytes = Buffer.from(signedXdr, 'base64').length;
  const fc = res.resultXdr.feeCharged;
  const feeCharged = Number((typeof fc === "function" ? fc.call(res.resultXdr) : fc).toString());
  return { hash: sent.hash, ledger: res.ledger, result: res.returnValue ? scValToNative(res.returnValue) : undefined, envelopeBytes, feeCharged };
}

// ---- vault helpers -------------------------------------------------------
export const vaultState = (vault) => simulateView(vault, 'state');

/** Signs `action` for the vault's current nonce with `key`. */
export async function signAction(vault, key, action, args) {
  const { nonce } = await vaultState(vault);
  return signDigest(key.secretKey, digest(vault, nonce, action, args));
}
