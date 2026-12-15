// Step 0: generate a TEST ML-DSA-65 keypair, sign a message, emit hex args.
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const hex = (u) => Buffer.from(u).toString('hex');
const keys = ml_dsa65.keygen(randomBytes(32));
const msg = new TextEncoder().encode('Lattice Will step 0: ML-DSA-65 verified inside Soroban');
const ctx = new TextEncoder().encode('lattice-will/v1');
const sig = ml_dsa65.sign(msg, keys.secretKey, { context: ctx });
if (!ml_dsa65.verify(sig, msg, keys.publicKey, { context: ctx })) throw new Error('local verify failed');
const out = { pk: hex(keys.publicKey), msg: hex(msg), sig: hex(sig), ctx: hex(ctx) };
writeFileSync(process.argv[2] ?? 'probe-args.json', JSON.stringify(out));
console.log('pk', keys.publicKey.length, 'sig', sig.length, 'msg', msg.length);
