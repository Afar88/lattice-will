// ML-DSA-65 (FIPS 204) keys and signing in the browser.
// Keys never leave the device. The secret key is stored encrypted with a passphrase (AES-GCM, PBKDF2).
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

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

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h: string) => new Uint8Array((h.match(/.{2}/g) ?? []).map((x) => parseInt(x, 16)));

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

export type StoredKey = { label: string; publicKey: string; salt: string; iv: string; ct: string };

export async function encryptKey(label: string, kp: PqKeypair, passphrase: string): Promise<StoredKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, kp.secretKey as Uint8Array<ArrayBuffer>));
  return { label, publicKey: toHex(kp.publicKey), salt: toHex(salt), iv: toHex(iv), ct: toHex(ct) };
}

export async function decryptKey(s: StoredKey, passphrase: string): Promise<PqKeypair> {
  const key = await deriveKey(passphrase, fromHex(s.salt));
  const sk = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(s.iv) as Uint8Array<ArrayBuffer> }, key, fromHex(s.ct) as Uint8Array<ArrayBuffer>));
  return { publicKey: fromHex(s.publicKey), secretKey: sk };
}

const STORE = 'lattice-will.keys';
export const loadKeys = (): StoredKey[] => JSON.parse(localStorage.getItem(STORE) ?? '[]');
export const saveKey = (k: StoredKey) => localStorage.setItem(STORE, JSON.stringify([...loadKeys().filter((x) => x.label !== k.label), k]));
export const removeKey = (label: string) => localStorage.setItem(STORE, JSON.stringify(loadKeys().filter((x) => x.label !== label)));
