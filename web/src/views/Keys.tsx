import { useState } from 'react';
import { encryptKey, generateKeypair, loadKeys, removeKey, saveKey, PK_BYTES, SIG_BYTES } from '../lib/pq';

const LABELS = ['owner', 'heir', 'new-owner'] as const;

export default function Keys() {
  const [keys, setKeys] = useState(loadKeys());
  const [label, setLabel] = useState<string>('owner');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  async function create() {
    if (pass.length < 8) return alert('Use a passphrase of at least 8 characters.');
    if (keys.some((k) => k.label === label) && !confirm(`Replace the existing ${label} key? Any vault it guards will need the old one.`)) return;
    setBusy(true);
    saveKey(await encryptKey(label, generateKeypair(), pass));
    setKeys(loadKeys()); setPass(''); setBusy(false);
  }
  return (
    <div>
      <h2>Quantum-safe keys (ML-DSA-65)</h2>
      <p>Keys are made and kept on this device, encrypted with your passphrase. They never leave it. Public key {PK_BYTES.toLocaleString()} bytes, signature {SIG_BYTES.toLocaleString()} bytes.</p>
      <label>Key <select value={label} onChange={(e) => setLabel(e.target.value)}>{LABELS.map((l) => <option key={l}>{l}</option>)}</select></label>
      <label>Passphrase <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
      <button disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create key'}</button>
      <ul className="keys">{keys.map((k) => (
        <li key={k.label}>
          <b>{k.label}</b> <code>{k.publicKey.slice(0, 16)}…</code>
          <button className="ghost" onClick={async () => { await navigator.clipboard.writeText(k.publicKey); setCopied(k.label); }}>{copied === k.label ? 'Copied' : 'Copy public key'}</button>
          <button className="ghost" onClick={() => { if (confirm(`Delete the ${k.label} key from this device?`)) { removeKey(k.label); setKeys(loadKeys()); } }}>Delete</button>
        </li>
      ))}</ul>
      <p><small>Heirs: make a heir key here and send the owner your public key. Testnet only.</small></p>
    </div>
  );
}
