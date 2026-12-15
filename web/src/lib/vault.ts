// Browser client for the Lattice Will factory and vault (see docs/INTERFACE.md).
// Owner and heir actions are ML-DSA-65 signatures passed as contract arguments.
// The Stellar transaction itself is paid and signed by an ordinary Ed25519 account.
import { Buffer } from 'buffer';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  Address, Contract, Keypair, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr, Horizon,
} from '@stellar/stellar-sdk';
import { CONTRACTS, NETWORK, STROOPS, USDC_ISSUER } from './config';
import { signMl, type PqKeypair } from './pq';

export const server = new rpc.Server(NETWORK.rpcUrl);
export const horizon = new Horizon.Server(NETWORK.horizonUrl);

// ---- ScVal helpers (mirror the contract's digest encoding) -------------
const sv = {
  bytes: (u8: Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(u8)),
  optBytes: (u8?: Uint8Array | null) => (u8 ? xdr.ScVal.scvBytes(Buffer.from(u8)) : xdr.ScVal.scvVoid()),
  u64: (n: number | bigint) => nativeToScVal(BigInt(n), { type: 'u64' }),
  i128: (n: number | bigint) => nativeToScVal(BigInt(n), { type: 'i128' }),
  bool: (b: boolean) => xdr.ScVal.scvBool(b),
  sym: (s: string) => xdr.ScVal.scvSymbol(s),
  addr: (a: string) => new Address(a).toScVal(),
  vec: (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items),
  assets: (list: [string, bigint][]) =>
    xdr.ScVal.scvVec(list.map(([t, a]) => xdr.ScVal.scvVec([new Address(t).toScVal(), nativeToScVal(a, { type: 'i128' })]))),
};

export const keyHash = (pk: Uint8Array) => sha256(pk);

export function digest(vault: string, nonce: number | bigint, action: string, args: xdr.ScVal[]) {
  const pre = sv.vec([sv.sym('lw_v1'), sv.addr(vault), sv.u64(nonce), sv.sym(action), sv.vec(args)]);
  return sha256(pre.toXDR());
}

export const actionArgs = {
  init: (ownerPk: Uint8Array, heirPk: Uint8Array | null, period: number, demo: boolean) =>
    [sv.bytes(keyHash(ownerPk)), sv.optBytes(heirPk && keyHash(heirPk)), sv.u64(period), sv.bool(demo)],
  check_in: () => [],
  spend: (token: string, to: string, amount: bigint) => [sv.addr(token), sv.addr(to), sv.i128(amount)],
  set_heir: (heirPk: Uint8Array | null) => [sv.optBytes(heirPk && keyHash(heirPk))],
  set_per: (period: number) => [sv.u64(period)],
  rotate: (newPk: Uint8Array) => [sv.bytes(keyHash(newPk))],
  cancel: () => [],
  claim: () => [],
  finish: () => [],
};

// ---- fee payer (Freighter or a labelled test wallet) --------------------
export type Payer = { address: string; kind: 'freighter' | 'test'; sign: (txXdr: string) => Promise<string> };

export function testPayer(secret: string): Payer {
  const kp = Keypair.fromSecret(secret);
  return {
    address: kp.publicKey(),
    kind: 'test',
    sign: async (x) => {
      const tx = TransactionBuilder.fromXDR(x, NETWORK.passphrase);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

export async function freighterPayer(): Promise<Payer> {
  const f = await import('@stellar/freighter-api');
  const c = await f.isConnected();
  if (!c.isConnected) throw new Error('Freighter is not installed in this browser.');
  const acc = await f.requestAccess();
  if (acc.error) throw new Error(String(acc.error.message ?? acc.error));
  const net = await f.getNetworkDetails();
  if (net.networkPassphrase !== NETWORK.passphrase) throw new Error('Switch Freighter to Testnet first.');
  return {
    address: acc.address,
    kind: 'freighter',
    sign: async (x) => {
      const r = await f.signTransaction(x, { networkPassphrase: NETWORK.passphrase, address: acc.address });
      if (r.error) throw new Error(String(r.error.message ?? r.error));
      return r.signedTxXdr;
    },
  };
}

export async function friendbot(address: string) {
  const r = await fetch(`${NETWORK.friendbot}?addr=${encodeURIComponent(address)}`);
  if (!r.ok && r.status !== 400) throw new Error(`Friendbot failed (${r.status})`);
}

// ---- RPC ----------------------------------------------------------------
export async function view<T = unknown>(contractId: string, method: string, args: xdr.ScVal[] = []): Promise<T> {
  const src = Keypair.random().publicKey();
  const acct = { accountId: () => src, sequenceNumber: () => '0', incrementSequenceNumber() {} };
  const tx = new TransactionBuilder(acct as never, { fee: '100', networkPassphrase: NETWORK.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(friendly(sim.error));
  return scValToNative(sim.result!.retval) as T;
}

export type TxResult = { hash: string; ledger: number; feeCharged: number; envelopeBytes: number; result?: unknown };

export async function invoke(payer: Payer, contractId: string, method: string, args: xdr.ScVal[]): Promise<TxResult> {
  const acct = await server.getAccount(payer.address);
  const tx = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: NETWORK.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args)).setTimeout(120).build();
  let prepared;
  try { prepared = await server.prepareTransaction(tx); } catch (e) { throw new Error(friendly(String((e as Error).message ?? e))); }
  const signedXdr = await payer.sign(prepared.toXDR());
  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase));
  if (sent.status === 'ERROR') throw new Error('The network rejected the transaction.');
  let res: rpc.Api.GetTransactionResponse | undefined;
  for (let i = 0; i < 60; i++) {
    res = await server.getTransaction(sent.hash);
    if (res.status !== 'NOT_FOUND') break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (!res || res.status !== 'SUCCESS') throw new Error(`Transaction ${sent.hash} did not succeed.`);
  return {
    hash: sent.hash,
    ledger: res.ledger,
    feeCharged: feeOf(res.resultXdr),
    envelopeBytes: Buffer.from(signedXdr, 'base64').length,
    result: res.returnValue ? scValToNative(res.returnValue) : undefined,
  };
}

// SDK versions differ: feeCharged is a method on some, a value on others.
function feeOf(r: unknown): number {
  const f = (r as { feeCharged: unknown }).feeCharged;
  return Number(String(typeof f === 'function' ? (f as () => unknown).call(r) : f));
}

const VAULT_ERR: Record<number, string> = {
  1: 'That timer is outside the allowed range.', 2: 'This vault has no heir.', 3: 'A claim is already open.',
  4: 'There is no open claim.', 5: 'The timer has not run out yet.', 6: 'Amount must be above zero.', 7: 'That is already the owner key.',
};
export function friendly(msg: string): string {
  if (/InvalidInput/.test(msg) && /Crypto/.test(msg)) return 'The quantum-safe signature did not match this vault. Check you picked the right key.';
  if (/Error\(Auth/.test(msg)) return 'The wallet did not authorise this.';
  const m = msg.match(/Error\(Contract, #(\d+)\)/);
  if (m) return VAULT_ERR[Number(m[1])] ?? `Contract error #${m[1]}`;
  return msg.length > 220 ? msg.slice(0, 220) + '…' : msg;
}

// ---- reads ----------------------------------------------------------------
export type VaultState = {
  owner_key_hash: Uint8Array; heir_key_hash?: Uint8Array | null; period: bigint; last_check_in: bigint;
  deadline: bigint; claim_opened_at?: bigint | null; claimable: boolean; nonce: bigint; demo: boolean;
};

export const vaultOf = (user: string) => view<string | null | undefined>(CONTRACTS.factory, 'vault_of', [sv.addr(user)]);
export const vaultAddress = (user: string) => view<string>(CONTRACTS.factory, 'vault_address', [sv.addr(user)]);
export const vaultState = (vault: string) => view<VaultState>(vault, 'state');

export async function tokenBalance(token: string, holder: string): Promise<bigint> {
  try { return BigInt(await view<bigint>(token, 'balance', [sv.addr(holder)])); } catch { return 0n; }
}

export async function classicBalances(address: string) {
  const a = await horizon.loadAccount(address);
  const xlm = a.balances.find((b) => b.asset_type === 'native')?.balance ?? '0';
  const usdcLine = a.balances.find((b) => 'asset_code' in b && b.asset_code === 'USDC' && 'asset_issuer' in b && b.asset_issuer === USDC_ISSUER);
  return { xlm, usdc: usdcLine?.balance ?? '0', hasUsdcLine: !!usdcLine };
}

export const toStroops = (s: string) => {
  const [w, f = ''] = s.trim().split('.');
  return BigInt(w || '0') * STROOPS + BigInt((f + '0000000').slice(0, 7));
};
export const fromStroops = (n: bigint) => {
  const neg = n < 0n; const v = neg ? -n : n;
  const f = (v % STROOPS).toString().padStart(7, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${v / STROOPS}${f ? '.' + f : ''}`;
};

// ---- actions ----------------------------------------------------------------
async function signAction(vault: string, key: PqKeypair, action: string, args: xdr.ScVal[]) {
  const { nonce } = await vaultState(vault);
  return signMl(digest(vault, nonce, action, args), key.secretKey);
}

export async function createVault(payer: Payer, owner: PqKeypair, heirPk: Uint8Array | null, period: number, demo: boolean, assets: [string, bigint][]) {
  const vault = await vaultAddress(payer.address);
  const sig = signMl(digest(vault, 0, 'init', actionArgs.init(owner.publicKey, heirPk, period, demo)), owner.secretKey);
  const r = await invoke(payer, CONTRACTS.factory, 'create', [
    sv.addr(payer.address), sv.bytes(owner.publicKey), sv.optBytes(heirPk), sv.u64(period), sv.bool(demo), sv.bytes(sig), sv.assets(assets),
  ]);
  return { ...r, vault };
}

export const moveFunds = (payer: Payer, assets: [string, bigint][]) =>
  invoke(payer, CONTRACTS.factory, 'move_funds', [sv.addr(payer.address), sv.assets(assets)]);

export async function checkIn(payer: Payer, vault: string, key: PqKeypair) {
  return invoke(payer, vault, 'check_in', [sv.bytes(await signAction(vault, key, 'check_in', actionArgs.check_in()))]);
}
export async function spend(payer: Payer, vault: string, key: PqKeypair, token: string, to: string, amount: bigint) {
  const sig = await signAction(vault, key, 'spend', actionArgs.spend(token, to, amount));
  return invoke(payer, vault, 'spend', [sv.addr(token), sv.addr(to), sv.i128(amount), sv.bytes(sig)]);
}
export async function setHeir(payer: Payer, vault: string, key: PqKeypair, heirPk: Uint8Array | null) {
  const sig = await signAction(vault, key, 'set_heir', actionArgs.set_heir(heirPk));
  return invoke(payer, vault, 'set_heir', [sv.optBytes(heirPk), sv.bytes(sig)]);
}
export async function setPeriod(payer: Payer, vault: string, key: PqKeypair, period: number) {
  const sig = await signAction(vault, key, 'set_per', actionArgs.set_per(period));
  return invoke(payer, vault, 'set_period', [sv.u64(period), sv.bytes(sig)]);
}
export async function rotateOwner(payer: Payer, vault: string, key: PqKeypair, next: PqKeypair) {
  const { nonce } = await vaultState(vault);
  const d = digest(vault, nonce, 'rotate', actionArgs.rotate(next.publicKey));
  return invoke(payer, vault, 'rotate_owner', [sv.bytes(next.publicKey), sv.bytes(signMl(d, key.secretKey)), sv.bytes(signMl(d, next.secretKey))]);
}
export async function cancelClaim(payer: Payer, vault: string, key: PqKeypair) {
  return invoke(payer, vault, 'cancel_claim', [sv.bytes(await signAction(vault, key, 'cancel', actionArgs.cancel()))]);
}
export async function openClaim(payer: Payer, vault: string, heir: PqKeypair) {
  return invoke(payer, vault, 'open_claim', [sv.bytes(await signAction(vault, heir, 'claim', actionArgs.claim()))]);
}
export async function finishClaim(payer: Payer, vault: string, heir: PqKeypair) {
  return invoke(payer, vault, 'finish_claim', [sv.bytes(await signAction(vault, heir, 'finish', actionArgs.finish()))]);
}

export function secondsLeft(s: VaultState, now = Math.floor(Date.now() / 1000)) {
  return Math.max(0, Number(s.deadline) - now);
}
export function fmtDuration(sec: number) {
  if (sec <= 0) return '0s';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}
