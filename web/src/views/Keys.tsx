import { useState } from 'react';
import { useSession } from '../lib/useSession';
import { downloadJson, encryptKey, generateKeypair, loadKeys, removeKey, saveKey, PK_BYTES, SIG_BYTES, type StoredKey } from '../lib/pq';
import { Btn, Card, Field, Note, Spinner } from '../components/ui';

const LABELS: Record<string, string> = { owner: 'My key (owner)', 'new-owner': 'Replacement key (new-owner)' };

export default function Keys() {
  const { unlocked } = useSession();
  const [keys, setKeys] = useState(loadKeys());
  const [label, setLabel] = useState(loadKeys().some((k) => k.label === 'owner') ? 'new-owner' : 'owner');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function create() {
    if (keys.some((k) => k.label === label) && !confirm(`Replace the existing ${label} key? A vault it guards will need the old one.`)) return;
    setBusy(true);
    saveKey(await encryptKey(label, generateKeypair(), pass));
    setKeys(loadKeys()); setPass(''); setBusy(false); setMsg(`Made your ${label} key. Download a backup next.`);
  }
  return (
    <>
      <Card>
        <h2>Your quantum-safe keys</h2>
        <p className="muted">ML-DSA-65 keys (NIST FIPS 204), made and kept on this device, locked with your passphrase. Public key {PK_BYTES.toLocaleString()} bytes, signature {SIG_BYTES.toLocaleString()} bytes. Keep a backup: if this browser's data is cleared, the backup is the only way back into your vault.</p>
        {keys.length === 0 && <Note kind="info">No keys yet. The Vault tab walks you through making one.</Note>}
        {keys.map((k) => (
          <div className="heir" key={k.label}>
            <div className="spread">
              <div>
                <div style={{ fontWeight: 700 }}>{LABELS[k.label] ?? k.label} {unlocked[k.label] && <span className="pill ok">Unlocked</span>}</div>
                <code className="muted">{k.publicKey.slice(0, 20)}…</code>
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <Btn kind="ghost" className="btn-sm" onClick={() => downloadJson(`lattice-will-${k.label}-key-backup.json`, { kind: 'lattice-will-key-backup', note: 'Encrypted with your passphrase. Testnet.', ...k })}>Download backup</Btn>
              <Btn kind="quiet" className="btn-sm" onClick={() => { if (confirm(`Delete the ${k.label} key from this device? Without a backup you lose access to its vault.`)) { removeKey(k.label); setKeys(loadKeys()); } }}>Delete</Btn>
            </div>
          </div>
        ))}
        <label className="btn btn-quiet btn-block" style={{ cursor: 'pointer' }}>
          Restore a key from a backup file
          <input type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            try {
              const b = JSON.parse(await f.text()) as StoredKey & { kind?: string };
              if (b.kind !== 'lattice-will-key-backup' || !b.ct) throw new Error();
              saveKey({ label: b.label, publicKey: b.publicKey, salt: b.salt, iv: b.iv, ct: b.ct }); setKeys(loadKeys()); setMsg(`Restored your ${b.label} key.`);
            } catch { setMsg('That file is not a Lattice Will key backup.'); }
            e.target.value = '';
          }} />
        </label>
        {msg && <Note kind="ok">{msg}</Note>}
      </Card>
      <Card>
        <h3>Make a key</h3>
        <Field label="Which key">
          <select className="input" value={label} onChange={(e) => setLabel(e.target.value)}>{Object.entries(LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Passphrase" hint="At least 8 characters."><input className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <button className="btn btn-ghost btn-block" type="button" disabled={busy || pass.length < 8} onClick={create}>{busy && <Spinner dark />}Make key</button>
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 10 }}>Heirs don't need a key from here: you make their kits on the Heirs tab.</p>
      </Card>
    </>
  );
}
