import { useState } from 'react';
import { useSession } from '../lib/useSession';
import { downloadJson, encryptKey, keypairFromWords, loadKeys, newRecoveryWords, removeKey, saveKey, PK_BYTES, SIG_BYTES, toHex, type StoredKey } from '../lib/pq';
import { Btn, Card, Field, Note, RecoveryWords, Spinner } from '../components/ui';

const LABELS: Record<string, string> = { owner: 'My key (owner)', 'new-owner': 'Replacement key (new-owner)' };

export default function Keys() {
  const { unlocked } = useSession();
  const [keys, setKeys] = useState(loadKeys());
  const [label, setLabel] = useState(loadKeys().some((k) => k.label === 'owner') ? 'new-owner' : 'owner');
  const [pass, setPass] = useState(''), [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [words, setWords] = useState('');
  // Restore from 24 words
  const [rLabel, setRLabel] = useState('owner');
  const [rWords, setRWords] = useState('');
  const [rPass, setRPass] = useState(''), [rPass2, setRPass2] = useState('');
  const [rErr, setRErr] = useState('');
  function create() {
    if (keys.some((k) => k.label === label) && !confirm(`Replace the existing ${label} key? A vault it guards will need the old one.`)) return;
    setWords(newRecoveryWords());
  }
  async function saveNew() {
    setBusy(true);
    saveKey(await encryptKey(label, keypairFromWords(words), pass));
    setKeys(loadKeys()); setPass(''); setPass2(''); setWords(''); setBusy(false); setMsg(`Made your ${label} key. You can also download a backup file.`);
  }
  async function restore() {
    setRErr(''); setMsg('');
    let kp;
    try { kp = keypairFromWords(rWords); } catch (e) { setRErr((e as Error).message); return; }
    const old = keys.find((k) => k.label === rLabel);
    if (old && old.publicKey !== toHex(kp.publicKey) && !confirm(`Replace the ${rLabel} key on this device with the one from these words?`)) return;
    setBusy(true);
    saveKey(await encryptKey(rLabel, kp, rPass));
    setKeys(loadKeys()); setRWords(''); setRPass(''); setRPass2(''); setBusy(false);
    setMsg(`Restored your ${rLabel} key from its 24 words (${toHex(kp.publicKey).slice(0, 12)}…).`);
  }
  return (
    <>
      <Card>
        <h2>Your quantum-safe keys</h2>
        <p className="muted">ML-DSA-65 keys (NIST FIPS 204), made and kept on this device, locked with your passphrase. Public key {PK_BYTES.toLocaleString()} bytes, signature {SIG_BYTES.toLocaleString()} bytes. Keys made here come with 24 recovery words. If this browser's data is cleared, your 24 words or a backup file bring the key back. Older keys have no words, so keep their backup file.</p>
        {keys.length === 0 && <Note kind="info">No keys yet. The Vault tab walks you through making one.</Note>}
        {keys.map((k) => (
          <div className="heir" key={k.label}>
            <div className="spread">
              <div>
                <div style={{ fontWeight: 700 }}>{LABELS[k.label] ?? k.label} {unlocked[k.label] ? <span className="pill ok">Unlocked</span> : <span className="pill soft">Locked</span>}</div>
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
        <h3>Restore from 24 words</h3>
        <p className="muted">Type your recovery words to rebuild the same key on this device, then pick a new passphrase for it.</p>
        <Field label="Which key">
          <select className="input" value={rLabel} onChange={(e) => setRLabel(e.target.value)}>{Object.entries(LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Your 24 words" hint="Separated by spaces, in order.">
          <textarea className="input mono" rows={4} autoComplete="off" autoCapitalize="none" spellCheck={false} value={rWords} onChange={(e) => setRWords(e.target.value)} />
        </Field>
        <Field label="New passphrase" hint="At least 8 characters."><input className="input" type="password" autoComplete="new-password" value={rPass} onChange={(e) => setRPass(e.target.value)} /></Field>
        <Field label="Repeat passphrase"><input className="input" type="password" autoComplete="new-password" value={rPass2} onChange={(e) => setRPass2(e.target.value)} /></Field>
        {rPass2 && rPass !== rPass2 && <Note kind="warn">The passphrases don't match yet.</Note>}
        <button className="btn btn-ghost btn-block" type="button" disabled={busy || !rWords.trim() || rPass.length < 8 || rPass !== rPass2} onClick={restore}>{busy && <Spinner dark />}Restore key</button>
        {rErr && <Note kind="err">{rErr}</Note>}
      </Card>
      <Card>
        {!words && <h3>Make a key</h3>}
        {words ? <RecoveryWords words={words} busy={busy} onDone={saveNew} /> : <>
        <Field label="Which key">
          <select className="input" value={label} onChange={(e) => setLabel(e.target.value)}>{Object.entries(LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Passphrase" hint="At least 8 characters."><input className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <Field label="Repeat passphrase"><input className="input" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} /></Field>
        {pass2 && pass !== pass2 && <Note kind="warn">The passphrases don't match yet.</Note>}
        <button className="btn btn-ghost btn-block" type="button" disabled={busy || pass.length < 8 || pass !== pass2} onClick={create}>{busy && <Spinner dark />}Make key</button>
        </>}
        <p className="muted" style={{ fontSize: '0.85rem', marginTop: 10 }}>Heirs don't need a key from here: you make their kits on the Heirs tab.</p>
      </Card>
    </>
  );
}
