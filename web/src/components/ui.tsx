import { useState } from 'react';
import { useSession } from '../lib/session';
import { loadKeys, type PqKeypair } from '../lib/pq';
import { txLink } from '../lib/config';
import type { TxResult } from '../lib/vault';

export function WalletBar() {
  const { payer, connectFreighter, useTestWallet, disconnect } = useSession();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<void>) => async () => {
    setErr(''); setBusy(true);
    try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (payer) {
    return (
      <div className="wallet">
        <span>{payer.kind === 'test' ? 'TEST WALLET' : 'Freighter'}: <code>{payer.address.slice(0, 6)}…{payer.address.slice(-4)}</code></span>
        <button className="ghost" onClick={disconnect}>Disconnect</button>
      </div>
    );
  }
  return (
    <div className="wallet">
      <button disabled={busy} onClick={run(connectFreighter)}>Connect Freighter</button>
      <button className="ghost" disabled={busy} onClick={run(useTestWallet)}>{busy ? 'Working…' : 'Use a test wallet'}</button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

/** Pick a stored ML-DSA key by label and unlock it with its passphrase. */
export function KeyUnlock({ label, onReady }: { label: 'owner' | 'heir' | 'new-owner'; onReady?: (k: PqKeypair) => void }) {
  const { unlocked, unlock } = useSession();
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const has = loadKeys().some((k) => k.label === label);
  if (unlocked[label]) return <p className="ok">{label} key unlocked.</p>;
  if (!has) return <p className="warn">No {label} key on this device yet. Make one in the Keys tab.</p>;
  return (
    <div className="row">
      <input type="password" placeholder={`${label} key passphrase`} value={pass} onChange={(e) => setPass(e.target.value)} />
      <button className="ghost" onClick={async () => {
        setErr('');
        try { const k = await unlock(label, pass); setPass(''); onReady?.(k); } catch (e) { setErr((e as Error).message); }
      }}>Unlock {label} key</button>
      {err && <span className="err">{err}</span>}
    </div>
  );
}

export function TxLine({ r, what }: { r: TxResult; what: string }) {
  return (
    <p className="tx">
      {what}: <a href={txLink(r.hash)} target="_blank" rel="noreferrer">{r.hash.slice(0, 10)}…</a>
      {' '}· fee {(r.feeCharged / 1e7).toFixed(5)} XLM · {r.envelopeBytes.toLocaleString()} bytes
    </p>
  );
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ r: TxResult; what: string }[]>([]);
  async function act(what: string, f: () => Promise<TxResult>) {
    setBusy(true); setErr('');
    try { const r = await f(); setDone((d) => [{ r, what }, ...d]); return r; }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  return { busy, err, done, act };
}

