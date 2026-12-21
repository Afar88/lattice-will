import { useState, type ReactNode } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { useSession } from '../lib/useSession';
import { loadKeys, type PqKeypair } from '../lib/pq';
import { accountLink, contractLink, txLink } from '../lib/config';
import type { TxResult } from '../lib/vault';
import { short } from '../lib/hooks';
import { Gem } from './Gem';

export { Gem };

export function Spinner({ dark }: { dark?: boolean }) { return <span className={`spinner${dark ? ' dark' : ''}`} aria-label="Working" />; }

export function Note({ kind = 'info', children }: { kind?: 'ok' | 'warn' | 'err' | 'info'; children: ReactNode }) {
  return <div className={`note ${kind}`} role={kind === 'err' ? 'alert' : undefined}>{children}</div>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass card ${className}`}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <Card className="empty"><Gem size={52} /><h2>{title}</h2>{children}</Card>;
}


/** Truncated address with copy + explorer link. Free-text input can end up here,
 *  so the link is only rendered when the value is a real StrKey; otherwise plain text. */
export function Addr({ value, kind }: { value: string; kind?: 'contract' | 'account' }) {
  const [copied, setCopied] = useState(false);
  const k = kind ?? (value.startsWith('C') ? 'contract' : 'account');
  const valid = k === 'contract' ? StrKey.isValidContract(value) : StrKey.isValidEd25519PublicKey(value);
  return (
    <span className="addr">
      {valid
        ? <a className="mono" href={k === 'contract' ? contractLink(value) : accountLink(value)} target="_blank" rel="noreferrer" title={value}>{short(value)}</a>
        : <code className="mono" title={value}>{short(value)}</code>}
      <button type="button" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy'}</button>
    </span>
  );
}

export function Btn({ kind = 'primary', busy, children, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'quiet' | 'danger'; busy?: boolean }) {
  return <button type="button" className={`btn btn-${kind} ${className}`} disabled={busy || p.disabled} {...p}>{busy && <Spinner dark={kind !== 'primary'} />}{children}</button>;
}

export function WalletChip() {
  const { payer, disconnect } = useSession();
  if (!payer) return <span className="pill net">Testnet</span>;
  return (
    <button type="button" className="chip" onClick={() => { if (confirm(`Disconnect ${payer.kind === 'test' ? 'the test wallet' : 'Freighter'} ${payer.address}?`)) disconnect(); }} title={`${payer.kind === 'test' ? 'Test wallet' : 'Freighter'} ${payer.address}. Tap to disconnect.`}>
      <span className="pill net">Testnet</span>{payer.kind === 'test' && <span className="wide-only">Test wallet · </span>}{short(payer.address, 4)}
    </button>
  );
}

/** Empty state with the two ways in. */
export function ConnectCard({ why }: { why: string }) {
  const { connectFreighter, useTestWallet } = useSession();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'' | 'f' | 't'>('');
  const run = (w: 'f' | 't', f: () => Promise<void>) => async () => {
    setErr(''); setBusy(w);
    try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(''); }
  };
  return (
    <Empty title="Connect a wallet">
      <p className="muted">{why}</p>
      <div className="stack">
        <Btn className="btn-block" busy={busy === 'f'} onClick={run('f', connectFreighter)}>Connect Freighter</Btn>
        <Btn kind="ghost" className="btn-block" busy={busy === 't'} onClick={run('t', useTestWallet)}>Use a test wallet</Btn>
      </div>
      <p className="muted" style={{ marginTop: 12, fontSize: '0.85rem' }}>A test wallet is a throwaway testnet account filled with free test XLM. Never real money.</p>
      {err && <Note kind="err">{err}</Note>}
      <details open className="quickstart" style={{ marginTop: 16, textAlign: "left" }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Try the whole lifecycle in ~5 minutes</summary>
        <ol className="muted" style={{ marginTop: 8, paddingLeft: 20, fontSize: '0.9rem', lineHeight: 1.6 }}>
          <li>Tap <b>Use a test wallet</b> — free test XLM appears in seconds.</li>
          <li>In <b>Keys</b>, make a quantum-safe key and write down the 24 words.</li>
          <li>In <b>Vault</b>, move coins in and pick the <b>2-minute demo timer</b> (real vaults run 30 days to 2 years).</li>
          <li>In <b>Heirs</b>, add an heir with a share; in <b>Letters</b>, seal them a message — then download their heir kit.</li>
          <li>Wait out the 2 minutes, open the <b>Claim</b> tab, and claim as the heir with the kit. Sealed letter opens, coins pay out.</li>
        </ol>
        <p className="muted" style={{ fontSize: '0.85rem' }}>That is the full inheritance flow — creation, check-ins, expiry, heir claim — compressed into minutes instead of months.</p>
      </details>
    </Empty>
  );
}

/** Unlock a stored ML-DSA key with its passphrase. */
export function KeyUnlock({ label, what, onReady }: { label: 'owner' | 'new-owner'; what?: string; onReady?: (k: PqKeypair) => void }) {
  const { unlocked, unlock } = useSession();
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (unlocked[label]) return null;
  const has = loadKeys().some((k) => k.label === label);
  if (!has) return <Note kind="warn">No {label === 'owner' ? 'quantum-safe key' : 'new key'} on this device yet. Make one in the Keys tab.</Note>;
  return (
    <form className="glass card" onSubmit={async (e) => {
      e.preventDefault(); setErr(''); setBusy(true);
      try { const k = await unlock(label, pass); setPass(''); onReady?.(k); } catch (er) { setErr((er as Error).message); } finally { setBusy(false); }
    }}>
      <h3>🔒 Unlock your key</h3>
      <p className="muted">{what ?? 'Your quantum-safe key signs this. Enter its passphrase to unlock it for this session.'}</p>
      <label className="field">Passphrase<input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
      <button className="btn btn-primary btn-block" disabled={busy || !pass} type="submit">{busy && <Spinner />}Unlock</button>
      {err && <Note kind="err">{err}</Note>}
    </form>
  );
}

export function TxList({ done }: { done: { r: TxResult; what: string }[] }) {
  if (!done.length) return null;
  return (
    <ul className="txlist">{done.map(({ r, what }) => (
      <li key={r.hash}><span>✓ {what}</span><a href={txLink(r.hash)} target="_blank" rel="noreferrer">View tx · fee {(r.feeCharged / 1e7).toFixed(4)} XLM ↗</a></li>
    ))}</ul>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field">{label}{children}{hint && <span className="hint">{hint}</span>}</label>;
}

/** Shows a new key's 24 recovery words once, and waits for the owner to confirm they wrote them down. */
export function RecoveryWords({ words, busy, onDone }: { words: string; busy?: boolean; onDone: () => void }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="stack">
      <h3>Your 24 recovery words</h3>
      <Note kind="warn">Write these down on paper, in order, and keep them somewhere private. Anyone with them controls your vault. You will not see them again.</Note>
      <ol className="words">{words.split(' ').map((w, i) => <li key={i}><span>{i + 1}</span>{w}</li>)}</ol>
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I wrote down all 24 words.</label>
      <button className="btn btn-primary btn-block" type="button" disabled={!ok || busy} onClick={onDone}>{busy && <Spinner />}Continue</button>
    </div>
  );
}
