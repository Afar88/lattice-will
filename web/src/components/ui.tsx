import { useState, type ReactNode } from 'react';
import { useSession } from '../lib/useSession';
import { loadKeys, type PqKeypair } from '../lib/pq';
import { accountLink, contractLink, txLink } from '../lib/config';
import type { TxResult } from '../lib/vault';
import { short } from '../lib/hooks';

export function Gem({ size = 40 }: { size?: number }) {
  return (
    <svg className="gem" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e9fbff" /><stop offset="1" stopColor="#8fdcec" /></linearGradient>
        <linearGradient id="g2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#efe7ff" /><stop offset="1" stopColor="#9f86f0" /></linearGradient>
        <linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d4fe0" /><stop offset="1" stopColor="#2d6fbf" /></linearGradient>
      </defs>
      <path d="M32 3 L58 22 L32 61 L6 22 Z" fill="url(#g3)" />
      <path d="M32 3 L46 22 L32 61 Z" fill="url(#g2)" opacity=".9" />
      <path d="M32 3 L18 22 L32 61 Z" fill="url(#g1)" opacity=".95" />
      <path d="M6 22 L58 22 L46 22 L32 3 L18 22 Z" fill="#fff" opacity=".55" />
      <path d="M18 22 L32 61 L46 22 Z" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1" />
    </svg>
  );
}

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


/** Truncated address with copy + explorer link. */
export function Addr({ value, kind }: { value: string; kind?: 'contract' | 'account' }) {
  const [copied, setCopied] = useState(false);
  const k = kind ?? (value.startsWith('C') ? 'contract' : 'account');
  return (
    <span className="addr">
      <a className="mono" href={k === 'contract' ? contractLink(value) : accountLink(value)} target="_blank" rel="noreferrer" title={value}>{short(value)}</a>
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
