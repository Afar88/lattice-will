import { readFileSync, readdirSync } from 'node:fs';
import { actionArgs, digest, signDigest, simulateView, sv, vaultState, server, CONTEXT, NETWORK } from './lib/lattice-mainnet.mjs';
import { Contract, Keypair, TransactionBuilder, rpc, Asset, Networks } from '@stellar/stellar-sdk';

const vault = readFileSync('./out/mainnet-vault.txt','utf8').trim();
const XLM_SAC = Asset.native().contractId(Networks.PUBLIC);
const XLM = 10_000_000n;

// reconstruct keys? we can't — they were random per run. Instead just compare digests structurally.
const st = await vaultState(vault);
console.log('nonce now:', st.nonce.toString());

// compare client digest vs contract view digest for a spend-shaped arg set
const fakeTo = Keypair.random().publicKey();
const args = actionArgs.spend(XLM_SAC, fakeTo, XLM / 2n);
const d = digest(vault, BigInt(st.nonce.toString()), 'spend', args);
const view = await simulateView(vault, 'digest', [sv.sym('spend'), sv.vec(args)]);
const hex = (u) => Buffer.from(u instanceof Uint8Array ? u : Object.values(u)).toString('hex');
console.log('client digest:', hex(d));
console.log('view digest  :', hex(view));
console.log('match:', hex(d) === hex(view));
// also test what the view returns for u64 nonce encoding — inspect signing inputs
console.log('view type:', view?.constructor?.name, Array.isArray(view), view instanceof Uint8Array);
