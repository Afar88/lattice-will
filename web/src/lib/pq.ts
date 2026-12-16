// ML-DSA-65 (FIPS 204) keys and signing, ML-KEM-768 (FIPS 203) sealed letters, in the browser.
// Keys never leave the device. The secret key is stored encrypted with a passphrase (AES-GCM, PBKDF2).
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

export const PK_BYTES = 1952;
export const SIG_BYTES = 3309;

export type PqKeypair = { publicKey: Uint8Array; secretKey: Uint8Array };

export function generateKeypair(seed?: Uint8Array): PqKeypair {
  return ml_dsa65.keygen(seed);
}

// FIPS 204 pure ML-DSA with the context string the vault expects.
export const CONTEXT = new TextEncoder().encode('lattice-will/v1');

export function signMl(digest: Uint8Array, secretKey: Uint8Array): Uint8Array {
  return ml_dsa65.sign(digest, secretKey, { context: CONTEXT });
}

export function verifyMl(sig: Uint8Array, digest: Uint8Array, publicKey: Uint8Array): boolean {
  return ml_dsa65.verify(sig, digest, publicKey, { context: CONTEXT });
}

// ---- 24-word recovery phrase for the owner's key -----------------------------
// BIP-39 English words carry 256 bits of entropy (24 words, the last word holds a checksum).
// ML-DSA-65 key derivation (documented choice, do not change: it would change every restored key):
//   seed = SHA-256( utf8("lattice-will/v1/mldsa") || entropy32 )
//   keypair = ml_dsa65.keygen(seed)
// The domain tag keeps this seed apart from any other use of the same words (e.g. a wallet).
// Note: this is NOT the BIP-39 PBKDF2 "seed"; there is no BIP-39 passphrase.
const WORDS_TAG = new TextEncoder().encode('lattice-will/v1/mldsa');

export const newRecoveryWords = (): string => generateMnemonic(wordlist, 256);

/** Tidy what a person typed: lower case, single spaces. */
export const normWords = (text: string) => text.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');

/** Rebuild the owner key from its 24 words. Throws a plain-words error on a bad phrase. */
export function keypairFromWords(text: string): PqKeypair {
  const words = normWords(text);
  const list = words ? words.split(' ') : [];
  if (list.length !== 24) throw new Error(`Enter all 24 words (you have ${list.length}).`);
  const bad = list.find((w) => !wordlist.includes(w));
  if (bad) throw new Error(`"${bad}" is not one of the recovery words. Check its spelling.`);
  if (!validateMnemonic(words, wordlist)) throw new Error("These words don't check out. Check each word and their order.");
  const entropy = mnemonicToEntropy(words, wordlist);
  const pre = new Uint8Array(WORDS_TAG.length + entropy.length);
  pre.set(WORDS_TAG, 0); pre.set(entropy, WORDS_TAG.length);
  return generateKeypair(sha256(pre));
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
/** Hex from a kit or backup file. Fails with a clear message instead of NaN bytes. */
export function fromHex(h: string): Uint8Array {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(h)) throw new Error('This data is not valid hex, so the kit or backup looks damaged or was edited by hand.');
  return new Uint8Array((h.match(/.{2}/g) ?? []).map((x) => parseInt(x, 16)));
}

async function deriveKey(passphrase: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase) as Uint8Array<ArrayBuffer>, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as Uint8Array<ArrayBuffer>, iterations: 310_000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

type Sealed = { salt: string; iv: string; ct: string };
async function sealBytes(data: Uint8Array, passphrase: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as Uint8Array<ArrayBuffer>));
  return { salt: toHex(salt), iv: toHex(iv), ct: toHex(ct) };
}
async function openBytes(s: Sealed, passphrase: string): Promise<Uint8Array> {
  const key = await deriveKey(passphrase, fromHex(s.salt));
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(s.iv) as Uint8Array<ArrayBuffer> }, key, fromHex(s.ct) as Uint8Array<ArrayBuffer>));
}

export type StoredKey = { label: string; publicKey: string; salt: string; iv: string; ct: string };

export async function encryptKey(label: string, kp: PqKeypair, passphrase: string): Promise<StoredKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, kp.secretKey as Uint8Array<ArrayBuffer>));
  return { label, publicKey: toHex(kp.publicKey), salt: toHex(salt), iv: toHex(iv), ct: toHex(ct) };
}

export async function decryptKey(s: StoredKey, passphrase: string): Promise<PqKeypair> {
  const salt = fromHex(s.salt), iv = fromHex(s.iv), ct = fromHex(s.ct); // hex errors carry their own message
  const key = await deriveKey(passphrase, salt);
  let sk: Uint8Array;
  try {
    sk = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> }, key, ct as Uint8Array<ArrayBuffer>));
  } catch { throw new Error('Wrong passphrase.'); }
  // Catch a tampered or stale entry here, not later on chain with "signature did not match".
  const publicKey = fromHex(s.publicKey);
  let derived: Uint8Array;
  try { derived = ml_dsa65.getPublicKey(sk); } catch { throw new Error('This key did not open cleanly: its stored entry looks damaged. Restore it from your 24 words or a backup file.'); }
  if (toHex(derived) !== toHex(publicKey)) throw new Error('This key did not open cleanly: its secret does not match its public key. Restore it from your 24 words or a backup file.');
  return { publicKey, secretKey: sk };
}

const STORE = 'lattice-will.keys';
export const loadKeys = (): StoredKey[] => JSON.parse(localStorage.getItem(STORE) ?? '[]');
export const saveKey = (k: StoredKey) => localStorage.setItem(STORE, JSON.stringify([...loadKeys().filter((x) => x.label !== k.label), k]));
export const removeKey = (label: string) => localStorage.setItem(STORE, JSON.stringify(loadKeys().filter((x) => x.label !== label)));

// ---- ML-KEM-768 sealed letters (FIPS 203) ----------------------------------
// Layout (same as scripts/e2e.mjs): kem_ciphertext (1088) ‖ iv (12) ‖ AES-256-GCM ciphertext+tag.
// The 32-byte ML-KEM shared secret is the AES-256 key.
export const KEM_PK_BYTES = 1184;
const KEM_CT = 1088;
export type KemKeypair = { publicKey: Uint8Array; secretKey: Uint8Array };
export const generateKem = (seed?: Uint8Array): KemKeypair => ml_kem768.keygen(seed);

const buf = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>;

export async function sealLetter(kemPk: Uint8Array, text: string): Promise<Uint8Array> {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(kemPk);
  const key = await crypto.subtle.importKey('raw', buf(sharedSecret), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(KEM_CT + 12 + ct.length);
  out.set(cipherText, 0); out.set(iv, KEM_CT); out.set(ct, KEM_CT + 12);
  return out;
}

export async function openLetter(kemSk: Uint8Array, blob: Uint8Array): Promise<string> {
  const ss = ml_kem768.decapsulate(blob.slice(0, KEM_CT), kemSk);
  const key = await crypto.subtle.importKey('raw', buf(ss), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(blob.slice(KEM_CT, KEM_CT + 12)) }, key, buf(blob.slice(KEM_CT + 12)));
  return new TextDecoder().decode(pt);
}
/** Bytes a letter of `text` takes on chain once sealed. */
export const sealedSize = (text: string) => KEM_CT + 12 + new TextEncoder().encode(text).length + 16;

// ---- Heir kit: the heir's own keys, made on the owner's device and handed over privately ---------
export type HeirKit = {
  kind: 'lattice-will-heir-kit'; version: 2; network: 'testnet';
  name: string; vault?: string; index?: number;
  mlDsaSeed?: string; mlKemSeed?: string; // hex; keys are re-derived from these (absent while locked)
  publicKey: string; kemPublicKey: string; // hex, for checking
  payout?: string; testPayoutSecret?: string; // testnet demo only: a throwaway payout wallet made for this heir
  // Optional passphrase lock: the secret fields above, as JSON, sealed with the same PBKDF2 + AES-GCM as owner keys.
  locked?: Sealed;
};

type KitSecrets = Pick<HeirKit, 'mlDsaSeed' | 'mlKemSeed' | 'testPayoutSecret'>;

/** Lock a kit's secret keys with a passphrase. Public keys, name and vault stay readable. */
export async function lockKit(kit: HeirKit, passphrase: string): Promise<HeirKit> {
  const { mlDsaSeed, mlKemSeed, testPayoutSecret, ...pub } = kit;
  const secrets: KitSecrets = { mlDsaSeed, mlKemSeed, testPayoutSecret };
  return { ...pub, locked: await sealBytes(new TextEncoder().encode(JSON.stringify(secrets)), passphrase) };
}

/** Open a locked kit. Throws "Wrong passphrase." when it does not open. */
export async function unlockKit(kit: HeirKit, passphrase: string): Promise<HeirKit> {
  if (!kit.locked) return kit;
  let secrets: KitSecrets;
  try { secrets = JSON.parse(new TextDecoder().decode(await openBytes(kit.locked, passphrase))); } catch { throw new Error('Wrong passphrase.'); }
  const { locked: _locked, ...pub } = kit; void _locked;
  return { ...pub, ...secrets };
}

export function newHeirKit(name: string): HeirKit {
  const dsaSeed = crypto.getRandomValues(new Uint8Array(32));
  const kemSeed = crypto.getRandomValues(new Uint8Array(64));
  const d = generateKeypair(dsaSeed), k = generateKem(kemSeed);
  return { kind: 'lattice-will-heir-kit', version: 2, network: 'testnet', name, mlDsaSeed: toHex(dsaSeed), mlKemSeed: toHex(kemSeed), publicKey: toHex(d.publicKey), kemPublicKey: toHex(k.publicKey) };
}

export function kitKeys(kit: HeirKit): { dsa: PqKeypair; kem: KemKeypair } {
  if (kit.locked) throw new Error('This heir kit is locked. Enter its passphrase first.');
  if (!kit.mlDsaSeed || !kit.mlKemSeed) throw new Error('This kit has no secret keys in it.');
  const dsa = generateKeypair(fromHex(kit.mlDsaSeed));
  const kem = generateKem(fromHex(kit.mlKemSeed));
  if (toHex(dsa.publicKey) !== kit.publicKey || toHex(kem.publicKey) !== kit.kemPublicKey) throw new Error('This heir kit is damaged: its keys do not match.');
  return { dsa, kem };
}

export function parseKit(text: string): HeirKit {
  let k: HeirKit;
  try { k = JSON.parse(text); } catch { throw new Error('That is not a heir kit file.'); }
  if (k?.kind !== 'lattice-will-heir-kit') throw new Error('That is not a heir kit file.');
  return k;
}

export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
