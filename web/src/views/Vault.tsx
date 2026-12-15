import { useEffect, useState } from 'react';
import { useSession } from '../lib/session';
import { CONTRACTS, TIMER, contractLink } from '../lib/config';
import {
  cancelClaim, checkIn, fmtDuration, fromStroops, rotateOwner, secondsLeft, setHeir, setPeriod, spend,
  toStroops, tokenBalance, vaultOf, vaultState, type VaultState,
} from '../lib/vault';
import { fromHex, loadKeys, PK_BYTES, toHex } from '../lib/pq';
import { keyHash } from '../lib/vault';
import { KeyUnlock, TxLine, useAction } from '../components/ui';

export function useVaultView(vault: string) {
  const [st, setSt] = useState<VaultState | null>(null);
  const [bal, setBal] = useState<{ xlm: bigint; usdc: bigint } | null>(null);
  const [err, setErr] = useState('');
  const [, tick] = useState(0);
  async function load() {
    if (!vault) return;
    try {
      setErr('');
      const [s, x, u] = await Promise.all([vaultState(vault), tokenBalance(CONTRACTS.xlm, vault), tokenBalance(CONTRACTS.usdc, vault)]);
      setSt(s); setBal({ xlm: x, usdc: u });
    } catch (e) { setSt(null); setErr((e as Error).message); }
  }
  useEffect(() => { load(); }, [vault]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return { st, bal, err, load };
}

export function StateCard({ vault, st, bal }: { vault: string; st: VaultState; bal: { xlm: bigint; usdc: bigint } | null }) {
  const left = secondsLeft(st);
  const status = st.claim_opened_at != null ? (st.claimable || left === 0 ? 'Claimable by heir' : 'Claim pending') : 'Active';
  return (
    <div className="card">
      <p><a href={contractLink(vault)} target="_blank" rel="noreferrer"><code>{vault.slice(0, 8)}…{vault.slice(-4)}</code></a> · <b>{status}</b>{st.demo && ' · demo vault'}</p>
      {bal && <p className="big-num">{fromStroops(bal.xlm)} XLM · {fromStroops(bal.usdc)} USDC</p>}
      <p>Timer: {fmtDuration(Number(st.period))} · {left > 0 ? <>runs out in <b>{fmtDuration(left)}</b></> : <b>ran out</b>}</p>
      <p>Heir: {st.heir_key_hash ? <code>{toHex(st.heir_key_hash).slice(0, 12)}…</code> : 'none'}</p>
    </div>
  );
}

function whoseKey(st: VaultState) {
  const mine = loadKeys().map((k) => ({ label: k.label, hash: toHex(keyHash(fromHex(k.publicKey))) }));
  return mine.find((k) => k.hash === toHex(st.owner_key_hash))?.label as 'owner' | 'heir' | 'new-owner' | undefined;
}

export default function Vault({ initial }: { initial: string }) {
  const { payer, unlocked } = useSession();
  const [vault, setVault] = useState(initial);
  const { st, bal, err: loadErr, load } = useVaultView(vault);
  const { busy, err, done, act } = useAction();
  const [heirHex, setHeirHex] = useState('');
  const [period, setPer] = useState(String(TIMER.def / 86400));
  const [to, setTo] = useState('');
  const [amt, setAmt] = useState('');
  const [token, setToken] = useState(CONTRACTS.xlm);

  useEffect(() => { if (!vault && payer) vaultOf(payer.address).then((v) => v && setVault(v)).catch(() => {}); }, [payer?.address]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = st ? whoseKey(st) : undefined;
  const key = label ? unlocked[label] : undefined;
  const run = (what: string, f: () => Promise<any>) => act(what, f).then(load); // eslint-disable-line @typescript-eslint/no-explicit-any

  return (
    <div>
      <h2>My vault</h2>
      <label>Vault address <input value={vault} placeholder="C…" onChange={(e) => setVault(e.target.value.trim())} /></label>
      {loadErr && <p className="err">{loadErr}</p>}
      {st && <StateCard vault={vault} st={st} bal={bal} />}
      {st && !label && <p className="warn">None of the keys on this device owns this vault.</p>}
      {st && label && <KeyUnlock label={label} />}
      {st && key && payer && <>
        <div className="actions">
          <button className="big" disabled={busy} onClick={() => run("Checked in, I'm still here", () => checkIn(payer, vault, key))}>I'm still here</button>
          {st.claim_opened_at != null && <button disabled={busy} onClick={() => run('Claim cancelled', () => cancelClaim(payer, vault, key))}>Cancel heir's claim</button>}
        </div>

        <h3>Spend</h3>
        <div className="row">
          <select value={token} onChange={(e) => setToken(e.target.value)}><option value={CONTRACTS.xlm}>XLM</option><option value={CONTRACTS.usdc}>USDC</option></select>
          <input inputMode="decimal" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} />
        </div>
        <input placeholder="To (G… or C… address)" value={to} onChange={(e) => setTo(e.target.value.trim())} />
        <button disabled={busy || !to || !amt} onClick={() => run('Sent', () => spend(payer, vault, key, token, to, toStroops(amt)))}>Send with quantum-safe signature</button>

        <h3>Heir</h3>
        <textarea rows={2} placeholder="New heir public key (hex), or leave empty to remove" value={heirHex} onChange={(e) => setHeirHex(e.target.value)} />
        <div className="row">
          {loadKeys().some((k) => k.label === 'heir') && label !== 'heir' &&
            <button className="ghost" onClick={() => setHeirHex(loadKeys().find((k) => k.label === 'heir')!.publicKey)}>Use heir key on this device</button>}
          <button disabled={busy} onClick={() => run('Heir updated', () => {
            const pk = heirHex.trim() ? fromHex(heirHex.trim()) : null;
            if (pk && pk.length !== PK_BYTES) throw new Error(`Heir key must be ${PK_BYTES} bytes.`);
            return setHeir(payer, vault, key, pk);
          })}>Save heir</button>
        </div>

        <h3>Silence timer</h3>
        <div className="row">
          <input inputMode="numeric" value={period} onChange={(e) => setPer(e.target.value)} /> <span>days (30 to 730{st.demo && ', or 0.0014 ≈ 2 min'})</span>
          <button disabled={busy} onClick={() => run('Timer updated', () => setPeriod(payer, vault, key, Math.round(Number(period) * 86400)))}>Save timer</button>
        </div>

        <h3>Rotate owner key</h3>
        <p>Make a key named "new-owner" in Keys, unlock it, then rotate. Both keys sign.</p>
        <KeyUnlock label="new-owner" />
        <button disabled={busy || !unlocked['new-owner']} onClick={() => run('Owner key rotated', () => rotateOwner(payer, vault, key, unlocked['new-owner']))}>Rotate to new key</button>
      </>}
      {st && key && !payer && <p className="warn">Connect a wallet to pay the network fee.</p>}
      {err && <p className="err">{err}</p>}
      {done.map((d) => <TxLine key={d.r.hash} {...d} />)}
    </div>
  );
}
