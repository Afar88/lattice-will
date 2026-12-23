// measure the real fee of factory.create on mainnet via simulation — no execution, no cost
import { Keypair } from '@stellar/stellar-sdk';
import { actionArgs, digest, invoke, newMlKey, signDigest, simulateView, sv, server } from './lib/lattice-mainnet.mjs';
import { rpc, Contract, TransactionBuilder, Account, Networks, Asset } from '@stellar/stellar-sdk';

const FACTORY = 'CDHBJWNWL3TWRMJQVKXOYHOSYCD5GKTZRHN5LOUG7YPZL52N4LXPNMBU';
const XLM_SAC = Asset.native().contractId(Networks.PUBLIC);
const deployer = Keypair.fromSecret(process.env.DEPLOYER_SECRET);
const owner = newMlKey();
const heir = newMlKey();
const soleHeir = [{ pk: heir.publicKey, payout: deployer.publicKey(), bps: 10_000 }];
const user = deployer.publicKey();
const vault = await simulateView(FACTORY, 'vault_address', [sv.addr(user)]);
const initSig = signDigest(owner.secretKey, digest(vault, 0, 'init', actionArgs.init(owner.publicKey, soleHeir, 120, true)));

for (const [label, assets] of [['empty assets', []], ['1 XLM initial', [[XLM_SAC, 10_000_000n]]]]) {
  const contract = new Contract(FACTORY);
  const acct = await server.getAccount(user);
  const tx = new TransactionBuilder(acct, { fee: '100000', networkPassphrase: Networks.PUBLIC })
    .addOperation(contract.call('create', sv.addr(user), sv.bytes(owner.publicKey), sv.heirs(soleHeir), sv.u64(120), sv.bool(true), sv.bytes(initSig), sv.assets(assets)))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (sim.error) { console.log(label, 'sim error:', String(sim.error).slice(0, 200)); continue; }
  console.log(label, '→ minResourceFee:', sim.minResourceFee, 'stroops =', Number(sim.minResourceFee) / 1e7, 'XLM');
}
