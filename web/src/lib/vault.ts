// Browser client for the Lattice Will factory and vault (see docs/INTERFACE.md).
// Owner and heir actions are ML-DSA-65 signatures passed as contract arguments.
// The Stellar transaction itself is paid and signed by an ordinary Ed25519 account.
import { Buffer } from 'buffer';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  Address, Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr, Horizon,
} from '@stellar/stellar-sdk';
import { CONTRACTS, NETWORK, STROOPS, USDC_ISSUER } from './config';
import { signMl, type PqKeypair } from './pq';

export const server = new rpc.Server(NETWORK.rpcUrl);
export const horizon = new Horizon.Server(NETWORK.horizonUrl);

// ---- ScVal helpers (mirror the contract's digest encoding) -------------
const sv = {
  bytes: (u8: Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(u8)),
  u32: (n: number) => xdr.ScVal.scvU32(Number(n)),
  optBytes: (u8?: Uint8Array | null) => (u8 ? xdr.ScVal.scvBytes(Buffer.from(u8)) : xdr.ScVal.scvVoid()),
  u64: (n: number | bigint) => nativeToScVal(BigInt(n), { type: 'u64' }),
  i128: (n: number | bigint) => nativeToScVal(BigInt(n), { type: 'i128' }),
  bool: (b: boolean) => xdr.ScVal.scvBool(b),
  sym: (s: string) => xdr.ScVal.scvSymbol(s),
  addr: (a: string) => new Address(a).toScVal(),
  vec: (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items),
  assets: (list: [string, bigint][]) =>
    xdr.ScVal.scvVec(list.map(([t, a]) => xdr.ScVal.scvVec([new Address(t).toScVal(), nativeToScVal(a, { type: 'i128' })]))),
  addrs: (list: string[]) => xdr.ScVal.scvVec(list.map((a) => new Address(a).toScVal())),
  /** `Vec<Heir>` as an argument: one ScMap per heir, symbol keys in this exact order: bps, kem_pk, payout, pk. */
  heirs: (list: HeirIn[]) => xdr.ScVal.scvVec(list.map((h) => xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('bps'), val: xdr.ScVal.scvU32(h.bps) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('kem_pk'), val: h.kemPk ? xdr.ScVal.scvBytes(Buffer.from(h.kemPk)) : xdr.ScVal.scvVoid() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('payout'), val: new Address(h.payout).toScVal() }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('pk'), val: xdr.ScVal.scvBytes(Buffer.from(h.pk)) }),
  ]))),
};
export { sv };

/** A heir as the app holds it. `bps` = share in basis points (10,000 = 100%). */
export type HeirIn = { pk: Uint8Array; payout: string; bps: number; kemPk?: Uint8Array | null };

export const keyHash = (pk: Uint8Array) => sha256(pk);

export function digest(vault: string, nonce: number | bigint, action: string, args: xdr.ScVal[]) {
  const pre = sv.vec([sv.sym('lw_v1'), sv.addr(vault), sv.u64(nonce), sv.sym(action), sv.vec(args)]);
  return sha256(pre.toXDR());
}

/** What the owner signs for a heir list: `[(sha256(pk), payout, bps, sha256(kem_pk) or Void)]`, in list order. */
export const heirsCommitment = (heirs: HeirIn[]) => sv.vec(heirs.map((h) => sv.vec([
  sv.bytes(keyHash(h.pk)), sv.addr(h.payout), sv.u32(h.bps), sv.optBytes(h.kemPk ? sha256(h.kemPk) : null),
])));

/** Args each action signs over, in the contract's order (docs/INTERFACE.md v2). */
export const actionArgs = {
  init: (ownerPk: Uint8Array, heirs: HeirIn[], period: number, demo: boolean) =>
    [sv.bytes(keyHash(ownerPk)), heirsCommitment(heirs), sv.u64(period), sv.bool(demo)],
  check_in: () => [],
  spend: (token: string, to: string, amount: bigint) => [sv.addr(token), sv.addr(to), sv.i128(amount)],
  set_heirs: (heirs: HeirIn[]) => [heirsCommitment(heirs)],
  set_letter: (heirIndex: number, blob: Uint8Array) => [sv.u32(heirIndex), sv.bytes(sha256(blob))],
  clear_letter: (heirIndex: number) => [sv.u32(heirIndex)],
  set_per: (period: number) => [sv.u64(period)],
  rotate: (newPk: Uint8Array) => [sv.bytes(keyHash(newPk))],
  cancel: () => [],
  claim: (heirIndex: number) => [sv.u32(heirIndex)],
  finish: (heirIndex: number) => [sv.u32(heirIndex)],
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
  try { prepared = await server.prepareTransaction(tx); } catch (e) { throw new Error(friendly(String((e as Error).message ?? e), contractId === CONTRACTS.factory)); }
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

// Vault error codes (docs/INTERFACE.md v2). Factory codes 1-3 overlap, so factory calls pass `factory`.
export const VAULT_ERR: Record<number, string> = {
  1: 'That timer is outside the allowed range (30 days to 2 years).',
  2: 'This vault has no heirs yet.',
  3: 'A claim is already open on this vault.',
  4: 'There is no open claim.',
  5: "The owner's timer has not run out yet. Try again after it does.",
  6: 'Amount must be above zero.',
  7: 'That is already the owner key.',
  8: 'Heir shares must add up to exactly 100%, and each heir needs more than 0%.',
  9: 'A vault can have at most 5 heirs.',
  10: 'This vault is closed: its funds were already shared out to the heirs.',
  11: "There is no heir at that number in this vault.",
  12: 'That letter is too long. Sealed letters can be up to 6,144 bytes.',
  13: 'Two heirs have the same key. Each heir needs their own.',
  14: 'The vault is still open, so there is nothing to share out yet.',
};
export const FACTORY_ERR: Record<number, string> = {
  1: 'This wallet already has a vault. Use Top up instead.',
  2: 'This wallet has no vault yet.',
  3: 'Amount must be above zero.',
};
export function friendly(msg: string, factory = false): string {
  if (/InvalidInput/.test(msg) && /Crypto/.test(msg)) return 'The quantum-safe signature did not match this vault. Check you are using the right key (or heir number).';
  if (/Error\(Auth/.test(msg)) return 'The wallet did not approve this.';
  if (/underfunded|insufficient|balance is not sufficient|#10\b.*balance/i.test(msg)) return 'Not enough balance for this and its network fee.';
  const m = msg.match(/Error\(Contract, #(\d+)\)/);
  if (m) return (factory ? FACTORY_ERR : VAULT_ERR)[Number(m[1])] ?? `Contract error #${m[1]}`;
  return msg.length > 220 ? msg.slice(0, 220) + '…' : msg;
}

// ---- reads ----------------------------------------------------------------
export type VaultState = {
  owner_key_hash: Uint8Array; heir_count: number; period: bigint; last_check_in: bigint; deadline: bigint;
  claim_opened_at?: bigint | null; claim_opened_by?: number | null; claimable: boolean; nonce: bigint; demo: boolean; closed: boolean;
};
export type Heir = { bps: number; kem_pk?: Uint8Array | null; payout: string; pk: Uint8Array };

export const vaultOf = (user: string) => view<string | null | undefined>(CONTRACTS.factory, 'vault_of', [sv.addr(user)]);
export const vaultAddress = (user: string) => view<string>(CONTRACTS.factory, 'vault_address', [sv.addr(user)]);
export const vaultState = (vault: string) => view<VaultState>(vault, 'state');
export const vaultHeirs = (vault: string) => view<Heir[]>(vault, 'heirs');
export async function readLetter(vault: string, heirIndex: number): Promise<Uint8Array | null> {
  const r = await view<Uint8Array | Buffer | null | undefined>(vault, 'letter', [sv.u32(heirIndex)]);
  return r ? new Uint8Array(r) : null;
}
/** The vault's own digest(), to check our encoding against the contract. */
export const chainDigest = async (vault: string, action: string, args: xdr.ScVal[]) =>
  new Uint8Array(await view<Uint8Array>(vault, 'digest', [sv.sym(action), sv.vec(args)]));

export async function tokenBalance(token: string, holder: string): Promise<bigint> {
  try { return BigInt(await view<bigint>(token, 'balance', [sv.addr(holder)])); } catch { return 0n; }
}

export async function classicBalances(address: string) {
  const a = await horizon.loadAccount(address);
  const xlm = a.balances.find((b) => b.asset_type === 'native')?.balance ?? '0';
  const usdcLine = a.balances.find((b) => 'asset_code' in b && b.asset_code === 'USDC' && 'asset_issuer' in b && b.asset_issuer === USDC_ISSUER);
  return { xlm, usdc: usdcLine?.balance ?? '0', hasUsdcLine: !!usdcLine };
}

/** Parse an amount someone typed into stroops, before any tx is built from it. */
export function toStroops(s: string): bigint {
  const t = s.trim();
  if (!t) return 0n;
  const m = /^(\d*)(?:\.(\d+))?$/.exec(t);
  if (!m) {
    if (t.startsWith('-')) throw new Error('Amounts cannot be negative.');
    throw new Error(`"${t}" is not a valid amount. Enter a plain number, like 12 or 12.5.`);
  }
  const f = m[2] ?? '';
  if (f.length > 7) throw new Error(`"${t}" has more than 7 decimal places; amounts only go to 7.`);
  return BigInt(m[1] || '0') * STROOPS + BigInt((f + '0000000').slice(0, 7));
}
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

export async function createVault(payer: Payer, owner: PqKeypair, heirs: HeirIn[], period: number, demo: boolean, assets: [string, bigint][]) {
  const vault = await vaultAddress(payer.address);
  const sig = signMl(digest(vault, 0, 'init', actionArgs.init(owner.publicKey, heirs, period, demo)), owner.secretKey);
  const r = await invoke(payer, CONTRACTS.factory, 'create', [
    sv.addr(payer.address), sv.bytes(owner.publicKey), sv.heirs(heirs), sv.u64(period), sv.bool(demo), sv.bytes(sig), sv.assets(assets),
  ]);
  return { ...r, vault };
}

/**
 * Close the payer's classic account for good (accountMerge): every remaining XLM,
 * including the minimum reserve, goes to `destination` and the account stops existing.
 * Irreversible. Fails if the account still has trustlines, offers or signers beyond the master key.
 */
export async function closeAccount(payer: Payer, destination: string) {
  Keypair.fromPublicKey(destination); // throws unless destination is a valid G… address
  const acct = await horizon.loadAccount(payer.address);
  const extras = acct.balances.filter((b) => b.asset_type !== 'native');
  if (extras.length) throw new Error('This account still holds other assets or trustlines. Remove those first — Stellar only closes empty accounts.');
  const tx = new TransactionBuilder(acct, { fee: '10000', networkPassphrase: NETWORK.passphrase })
    .addOperation(Operation.accountMerge({ destination })).setTimeout(120).build();
  const signedXdr = await payer.sign(tx.toXDR());
  const finalTx = TransactionBuilder.fromXDR(signedXdr, NETWORK.passphrase);
  const res = await horizon.submitTransaction(finalTx as Parameters<typeof horizon.submitTransaction>[0]);
  return { hash: res.hash, ledger: 0, feeCharged: 0, envelopeBytes: 0 };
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
export function checkHeirs(heirs: HeirIn[]) {
  if (heirs.length > 5) throw new Error(VAULT_ERR[9]);
  if (heirs.length && (heirs.some((h) => h.bps < 1) || heirs.reduce((a, h) => a + h.bps, 0) !== 10_000)) throw new Error(VAULT_ERR[8]);
  const seen = new Set(heirs.map((h) => Buffer.from(h.pk).toString('hex')));
  if (seen.size !== heirs.length) throw new Error(VAULT_ERR[13]);
}
export async function setHeirs(payer: Payer, vault: string, key: PqKeypair, heirs: HeirIn[]) {
  checkHeirs(heirs);
  const sig = await signAction(vault, key, 'set_heirs', actionArgs.set_heirs(heirs));
  return invoke(payer, vault, 'set_heirs', [sv.heirs(heirs), sv.bytes(sig)]);
}
export async function setLetter(payer: Payer, vault: string, key: PqKeypair, heirIndex: number, blob: Uint8Array) {
  if (blob.length > 6144) throw new Error(VAULT_ERR[12]);
  const sig = await signAction(vault, key, 'set_letter', actionArgs.set_letter(heirIndex, blob));
  return invoke(payer, vault, 'set_letter', [sv.u32(heirIndex), sv.bytes(blob), sv.bytes(sig)]);
}
export async function clearLetter(payer: Payer, vault: string, key: PqKeypair, heirIndex: number) {
  const sig = await signAction(vault, key, 'clear_letter', actionArgs.clear_letter(heirIndex));
  return invoke(payer, vault, 'clear_letter', [sv.u32(heirIndex), sv.bytes(sig)]);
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
export async function openClaim(payer: Payer, vault: string, heir: PqKeypair, heirIndex: number) {
  return invoke(payer, vault, 'open_claim', [sv.u32(heirIndex), sv.bytes(await signAction(vault, heir, 'claim', actionArgs.claim(heirIndex)))]);
}
/** `tokens`: every asset the vault holds (the contract cannot list balances itself). */
export async function finishClaim(payer: Payer, vault: string, heir: PqKeypair, heirIndex: number, tokens: string[]) {
  const sig = await signAction(vault, heir, 'finish', actionArgs.finish(heirIndex));
  return invoke(payer, vault, 'finish_claim', [sv.u32(heirIndex), sv.addrs(tokens), sv.bytes(sig)]);
}
/** Tokens with a balance in the vault, for finish_claim. */
export async function heldTokens(vault: string) {
  const [x, u] = await Promise.all([tokenBalance(CONTRACTS.xlm, vault), tokenBalance(CONTRACTS.usdc, vault)]);
  return [...(x > 0n ? [CONTRACTS.xlm] : []), ...(u > 0n ? [CONTRACTS.usdc] : [])];
}

export function secondsLeft(s: VaultState, now = Math.floor(Date.now() / 1000)) {
  return Math.max(0, Number(s.deadline) - now);
}
export function fmtDuration(sec: number) {
  if (sec <= 0) return '0s';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}
