import { useState } from 'react';
import { useSession } from '../lib/session';
import { finishClaim, openClaim, secondsLeft, fmtDuration } from '../lib/vault';
import { KeyUnlock, TxLine, useAction } from '../components/ui';
import { StateCard, useVaultView } from './Vault';

export default function Heir() {
  const { payer, unlocked } = useSession();
  const [vault, setVault] = useState('');
  const { st, bal, err: loadErr, load } = useVaultView(vault);
  const { busy, err, done, act } = useAction();
  const heir = unlocked.heir;
  const run = (what: string, f: () => Promise<any>) => act(what, f).then(load); // eslint-disable-line @typescript-eslint/no-explicit-any

  return (
    <div>
      <h2>Heir claim</h2>
      <p>If the owner goes silent past their timer, you can claim the vault with your own quantum-safe key. Opening a claim warns the owner, who can cancel it while they're still around.</p>
      <label>Vault address <input value={vault} placeholder="C…" onChange={(e) => setVault(e.target.value.trim())} /></label>
      {loadErr && <p className="err">{loadErr}</p>}
      {st && <StateCard vault={vault} st={st} bal={bal} />}
      {st && <KeyUnlock label="heir" />}
      {st && heir && payer && <div className="actions">
        {st.claim_opened_at == null
          ? <button className="big" disabled={busy || !st.heir_key_hash} onClick={() => run('Claim opened', () => openClaim(payer, vault, heir))}>Open claim</button>
          : <button className="big" disabled={busy || secondsLeft(st) > 0} onClick={() => run('Vault is now yours', () => finishClaim(payer, vault, heir))}>
              {secondsLeft(st) > 0 ? `Claimable in ${fmtDuration(secondsLeft(st))}` : 'Finish claim'}
            </button>}
      </div>}
      {st && heir && !payer && <p className="warn">Connect a wallet to pay the network fee.</p>}
      {err && <p className="err">{err}</p>}
      {done.map((d) => <TxLine key={d.r.hash} {...d} />)}
    </div>
  );
}
