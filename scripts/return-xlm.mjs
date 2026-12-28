import { Asset, Keypair, Horizon, Operation, TransactionBuilder, Networks } from '@stellar/stellar-sdk';
const kp = Keypair.fromSecret(process.env.DEPLOYER_SECRET);
const horizon = new Horizon.Server('https://horizon.stellar.org');
const DEST = 'GAPQZLGAUN6DOCHGVGTIHW3OCCCAZHGXIRLMKH76Z7764CINF4P7LBD4';
const acct = await horizon.loadAccount(kp.publicKey());
const bal = acct.balances.find(b => b.asset_type === 'native').balance;
// keep 0.6 XLM reserve+fees in the deployer, return the rest
const ret = (parseFloat(bal) - 0.6).toFixed(7);
console.log('balance', bal, 'returning', ret);
const tx = new TransactionBuilder(acct, { fee: '1000', networkPassphrase: Networks.PUBLIC })
  .addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: ret }))
  .setTimeout(60).build();
tx.sign(kp);
const res = await horizon.submitTransaction(tx);
console.log('returned, tx:', res.hash);
