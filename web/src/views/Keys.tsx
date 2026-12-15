import { useState } from 'react';
import { encryptKey, generateKeypair, loadKeys, saveKey, PK_BYTES } from '../lib/pq';

export default function Keys() {
  const [keys, setKeys] = useState(loadKeys());
  const [label, setLabel] = useState('owner');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  async function create() {
    if (pass.length < 8) return alert('Use a passphrase of at least 8 characters.');
    setBusy(true);
    saveKey(await encryptKey(label, generateKeypair(), pass));
    setKeys(loadKeys()); setPass(''); setBusy(false);
  }
  return (
    <div>
      <h2>Quantum-safe keys (ML-DSA-65)</h2>
      <p>Keys are made and kept on this device, encrypted with your passphrase. Public key: {PK_BYTES} bytes.</p>
      <label>Key name <select value={label} onChange={(e) => setLabel(e.target.value)}><option>owner</option><option>heir</option></select></label>
      <label>Passphrase <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
      <button disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create key'}</button>
      <ul>{keys.map((k) => <li key={k.label}><b>{k.label}</b> <code>{k.publicKey.slice(0, 16)}…</code></li>)}</ul>
    </div>
  );
}
